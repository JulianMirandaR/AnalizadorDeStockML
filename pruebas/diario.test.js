const test = require('node:test'), assert = require('node:assert');
const { baseNueva, mlSimulado, orden, haceDias } = require('./simulado');
const db = require('../api/_lib/db'), cuentas = require('../api/_lib/cuentas');
const { correr, CFG } = require('../tareas/diario');
CFG.esperaBase = 1;
const lineas = [];
const correrYa = (o = {}) => correr({ log: (l) => lineas.push(l), ...o });
async function preparar() {
    const pg = await baseNueva(), M = mlSimulado();
    for (const uid of [100, 200]) await cuentas.guardar({ user_id: uid, access_token: 'at-' + uid, refresh_token: uid + ':rt0', expires_in: 21600 }, 'C' + uid);
    for (let i = 1; i <= 230; i++) M.item(100, 'MLA' + i, { date_created: haceDias(10) }); // relleno: nuevas, no cuentan como "sin ventas"
    M.item(100, 'MLA1');                                          // vieja, vende
    M.item(100, 'MLA2');                                          // vieja, sin ventas, con visitas
    M.item(100, 'MLA3');                                          // vieja, sin ventas ni visitas
    M.item(100, 'MLA4');                                          // vieja, su única venta fue cancelada
    M.item(100, 'MLA5', { available_quantity: 0 });               // vieja, sin stock: no es "sin ventas"
    M.item(100, 'MLA6', { date_created: haceDias(10), pictures: [1], promo: 80, listing_type_id: 'gold_pro' });
    M.item(100, 'MLA7', { date_created: haceDias(10), attributes: [{ id: 'SELLER_SKU', value_name: 'SKU-MLA6' }] }); // gemela sin cuotas del mismo SKU
    M.item(200, 'MLA900');
    M.visitas = { MLA2: 40 };
    M.ordenes[100] = [orden(1, 'MLA1', 2, 3), orden(2, 'MLA1', 10, 4), orden(3, 'MLA4', 5, 1, 'cancelled')];
    for (let i = 0; i < 120; i++) M.ordenes[100].push(orden(1000 + i, 'MLA1', 40)); // más de una página
    return { pg, M };
}
const datos = async (uid) => (await db.q('select datos from resumenes where uid = $1', [uid]))[0].datos;
const una = async (t, v) => (await db.q(t, v))[0];

test('primera corrida: guarda todo y resume bien', async () => {
    const { M } = await preparar();
    M.fallas['/items/MLA9'] = { estado: 429, veces: 3 }; // límite pasajero: se reintenta
    assert.deepEqual(await correrYa(), ['completa', 'completa']);
    const r = await datos(100);
    assert.equal(r.activas, 230); assert.equal(r.sinStock, 1);
    assert.equal(r.sinVentas, 3); assert.equal(r.sinVentasConVisitas, 1); assert.equal(r.sinVentasSinVisitas, 2);
    assert.equal(r.sinPromocion, 228); assert.equal(r.pocasFotos, 1);
    assert.equal(r.skusSinCuotas, 227); // 229 con stock, menos las 2 del SKU que sí tiene cuotas
    assert.equal(r.unidades7, 3); assert.equal(r.unidades7Previas, 4);
    assert.equal((await una('select count(*)::int as n from ventas')).n, 123);
    assert.equal((await datos(200)).activas, 1);
    const todo = JSON.stringify(await db.q('select * from ventas limit 5')) + lineas.join();
    assert.ok(!todo.includes('NO-GUARDAR')); assert.ok(!/\$|Cubierta|SKU-/.test(lineas.join()));
});
test('segunda corrida: anota cambios, no duplica y no repite en el día', async () => {
    const { M } = await preparar();
    await correrYa();
    const antes = M.pedidos.length;
    await correrYa(); assert.equal(M.pedidos.length, antes);
    M.items.MLA1.price = 150; M.items.MLA2.available_quantity = 9; M.items.MLA3.status = 'paused';
    M.ordenes[100][0].status = 'cancelled';
    assert.deepEqual(await correrYa({ forzar: true }), ['completa', 'completa']);
    assert.deepEqual((await db.q('select mla, campo, antes, despues from cambios order by mla')), [
        { mla: 'MLA1', campo: 'precio', antes: '100', despues: '150' },
        { mla: 'MLA2', campo: 'stock', antes: '5', despues: '9' },
        { mla: 'MLA3', campo: 'estado', antes: 'active', despues: 'inactiva' }]);
    const r = await datos(100);
    assert.equal(r.activas, 229); assert.equal(r.cambiosPrecio, 1); assert.equal(r.unidades7, 0);
    assert.equal((await una('select count(*)::int as n from ventas')).n, 123);
});
test('si ML falla, no marca publicaciones como inactivas ni pisa el resumen', async () => {
    const { M } = await preparar();
    await correrYa();
    const guardadas = M.items; M.items = { MLA900: guardadas.MLA900 };
    assert.deepEqual(await correrYa({ forzar: true }), ['error', 'completa']);
    M.items = guardadas; M.fallas['/orders/search'] = { estado: 500, veces: 1e6 };
    assert.deepEqual(await correrYa({ forzar: true }), ['error', 'error']);
    assert.equal((await una(`select count(*)::int as n from publicaciones where uid = 100 and estado = 'active'`)).n, 230);
    assert.equal((await datos(100)).activas, 230);
    assert.match((await una(`select detalle->>'error' as e from corridas order by id desc limit 1`)).e, /500/);
});
test('una cuenta sin conectar no frena a la otra; sin permiso de visitas queda parcial', async () => {
    const { M } = await preparar();
    await db.q('delete from ml_cuentas where uid = 200');
    M.fallas['/visits/'] = { estado: 403, veces: 1e6 };
    assert.deepEqual(await correrYa(), ['parcial', 'error']);
});
test('sin ML_CUENTAS usa las cuentas conectadas, y avisa si no hay ninguna', async () => {
    await preparar();
    const antes = process.env.ML_CUENTAS; delete process.env.ML_CUENTAS;
    try {
        assert.deepEqual(await correrYa(), ['completa', 'completa']);
        await db.q('delete from ml_cuentas');
        await assert.rejects(correrYa(), /no hay cuentas conectadas/);
    } finally { process.env.ML_CUENTAS = antes; }
});
test('en GitHub la conexión la renueva la página, sin devolver el token', async () => {
    const { M } = await preparar();
    await db.q("update ml_cuentas set vence = now() - interval '1 hour'");
    process.env.PAGINA = 'https://pagina.test';
    try {
        assert.deepEqual(await correrYa(), ['completa', 'completa']);
        assert.equal(M.renovaciones, 2); assert.equal(M.pagina.length, 2);
        assert.ok(M.pagina.every(r => r.cuerpo === '{"ok":true}'));
    } finally { delete process.env.PAGINA; }
});

test('guarda comisión, cuotas y envío de cada publicación', async () => {
    await baseNueva(); const M = mlSimulado();
    await cuentas.guardar({ user_id: 100, access_token: 'at-100', refresh_token: '100:rt0', expires_in: 21600 }, 'C');
    await cuentas.guardar({ user_id: 200, access_token: 'at-200', refresh_token: '200:rt0', expires_in: 21600 }, 'D'); M.item(200, 'MLA9');
    M.item(100, 'MLA1'); M.item(100, 'MLA2', { listing_type_id: 'gold_pro', envio: 25 });
    M.item(100, 'MLA3', { listing_type_id: 'gold_pro', tags: ['3x_campaign'] }); M.item(100, 'MLA4', { shipping: { free_shipping: false } });
    const ver = () => db.q('select mla, comision::float as c, cuotas::float as q, envio::float as e from publicaciones where uid = 100 order by mla').then(l => l.map(x => [x.c, x.q, x.e]));
    await correr({ log: () => {} });
    assert.deepEqual(await ver(), [[0.13, 0, 10], [0.13, 0.129, 25], [0.13, 0.085, 10], [0.13, 0, 0]]);
    // Si ML deja de informar el envío, se conserva el último conocido
    M.items.MLA2.envio = null; await db.q("update publicaciones set envio_fecha = now() - interval '3 days'");
    await correr({ log: () => {}, forzar: true });
    assert.equal((await ver())[1][2], 25);
});
test('el día cambia a la medianoche de Argentina: la de ayer no cuenta y la de las 0 sí', async () => {
    await baseNueva(); const M = mlSimulado(); await cuentas.guardar({ user_id: 100, access_token: 'at-100', refresh_token: '100:rt0', expires_in: 21600 }, 'P'); M.item(100, 'MLA1');
    const antes = process.env.ML_CUENTAS; process.env.ML_CUENTAS = '100';
    try {
        await correr({ log: () => {} });
        const medianoche = "(date_trunc('day', now() at time zone 'America/Argentina/Buenos_Aires') at time zone 'America/Argentina/Buenos_Aires')", cuantas = async () => (await db.q('select count(*)::int as n from corridas'))[0].n;
        await db.q(`update corridas set inicio = ${medianoche}`); await correr({ log: () => {} }); assert.equal(await cuantas(), 1);
        await db.q(`update corridas set inicio = ${medianoche} - interval '1 second'`); await correr({ log: () => {} }); assert.equal(await cuantas(), 2);
    } finally { process.env.ML_CUENTAS = antes; }
});
