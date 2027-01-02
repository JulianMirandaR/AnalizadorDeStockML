const test = require('node:test'), assert = require('node:assert');
const { baseNueva, mlSimulado, orden, haceDias, llamar } = require('./simulado');
const db = require('../api/_lib/db'), cuentas = require('../api/_lib/cuentas');
const { correr, CFG } = require('../tareas/diario');
const { listar } = require('../api/_lib/sinventas'), api = require('../api/ml/sinventas');
CFG.esperaBase = 1;
async function preparar() {
    await baseNueva(); const M = mlSimulado();
    for (const uid of [100, 200]) await cuentas.guardar({ user_id: uid, access_token: 'at-' + uid, refresh_token: uid + ':rt0', expires_in: 21600 }, 'C' + uid);
    const sku = (s) => ({ attributes: [{ id: 'SELLER_SKU', value_name: s }] });
    M.item(100, 'MLA1');                                               // vende
    M.item(100, 'MLA2', { pictures: [1], promo: 80 });                 // la miran
    M.item(100, 'MLA3', { catalog_product_id: 'P1' });                 // la miran, de catálogo
    M.item(100, 'MLA4');                                               // nadie la ve
    M.item(100, 'MLA5', sku('SKU-MLA1'));                              // gemela de una que vende
    M.item(100, 'MLA6', { date_created: haceDias(5) });                // recién publicada
    M.item(100, 'MLA7', { available_quantity: 0 });                    // sin stock: no va
    M.item(100, 'MLA8');                                               // vendió, pero hace mucho
    M.item(100, 'MLA9');                                               // su venta reciente se canceló
    M.item(200, 'MLA20', sku('SKU-MLA1'));                             // mismo SKU en la otra cuenta
    M.visitas = { MLA2: 40, MLA3: 10, MLA4: 9 };
    M.ordenes[100] = [orden(1, 'MLA1', 3, 2), orden(2, 'MLA8', 120), orden(3, 'MLA9', 5, 1, 'cancelled')];
    await correr({ log: () => {} });
}
test('clasifica y recomienda según el motivo', async () => {
    await preparar();
    const f = Object.fromEntries((await listar(100)).map(x => [x.mla, x]));
    assert.deepEqual(Object.keys(f).sort(), ['MLA2', 'MLA3', 'MLA4', 'MLA5', 'MLA6', 'MLA8', 'MLA9']);
    assert.equal(f.MLA2.grupo, 'miran'); assert.deepEqual(f.MLA2.hacer, ['Comparar el precio con la competencia', 'Agregar fotos (tiene 1)']);
    assert.equal(f.MLA3.grupo, 'miran'); assert.equal(f.MLA3.hacer[0], 'Ver si el precio gana en el catálogo'); assert.ok(f.MLA3.hacer.includes('Sumarla a una promoción'));
    assert.equal(f.MLA4.grupo, 'nadie'); assert.equal(f.MLA5.grupo, 'otra'); assert.match(f.MLA5.hacer[0], /vendió 2 u\./);
    assert.equal(f.MLA6.grupo, 'nueva'); assert.equal(f.MLA8.ultimaVenta, 120); assert.equal(f.MLA9.ultimaVenta, null);
    assert.equal((await listar(200))[0].grupo, 'nadie'); // la gemela que vende es de la otra cuenta: no se mezclan
    await db.q("update publicaciones set visitas30 = null where mla = 'MLA2'");
    assert.equal((await listar(100)).find(x => x.mla === 'MLA2').grupo, 'medir');
});
test('coincide con el total de Inicio', async () => {
    await preparar();
    const r = (await db.q('select datos from resumenes where uid = 100'))[0].datos;
    assert.equal((await listar(100)).filter(x => x.edad >= 90).length, r.sinVentas);
});
test('solo responde a quien inició sesión y a cuentas habilitadas', async () => {
    await preparar();
    const cookie = 'ml_auth=' + db.firmar({ uid: 100, hasta: Date.now() + 60000 });
    assert.equal((await llamar(api)).estado, 401);
    assert.equal((await llamar(api, { cookie, url: '/api/ml/sinventas?cuenta=999' })).estado, 403);
    const d = JSON.parse((await llamar(api, { cookie, url: '/api/ml/sinventas?cuenta=200' })).cuerpo);
    assert.equal(d.cuenta, '200'); assert.equal(d.filas.length, 1); assert.equal(d.cuentas.length, 2);
});
test('la respuesta de 15.000 publicaciones entra en el límite de Vercel', () => {
    const { compactar, analizar } = require('../api/_lib/sinventas');
    const p = { mla: 'MLA1234567890', sku: 'SKU-LARGO-1234567', titulo: 'Neumático '.repeat(6), precio: 1234567.89, stock: 10, fotos: 2, visitas: 3, promo: false, edad: 400, ultimaVenta: null };
    const d = compactar(Array.from({ length: 15000 }, () => ({ ...p, ...analizar(p) })));
    assert.ok(Buffer.byteLength(JSON.stringify(d)) < 3e6);
    assert.deepEqual(d.filas[0][d.campos.indexOf('hacer')].map(i => d.textos[i]), analizar(p).hacer);
});
test('stock para la auditoría: solo cubiertas activas de la cuenta', async () => {
    await preparar();
    await db.q("update publicaciones set sku = 'CUB' where mla in ('MLA1', 'MLA2')");
    await db.q("update publicaciones set sku = 'CAM', categoria = 'MLA437316' where mla = 'MLA3'");
    await db.q("update publicaciones set sku = 'FILTRO', categoria = 'MLA999' where mla = 'MLA4'");
    await db.q("update publicaciones set sku = 'PAUSADA', estado = 'paused' where mla = 'MLA6'");
    const cookie = 'ml_auth=' + db.firmar({ uid: 100, hasta: Date.now() + 60000 });
    const r = await llamar(api, { url: '/api/ml/sinventas?ver=stock', cookie }); assert.equal(r.estado, 200);
    const d = JSON.parse(r.cuerpo), skus = d.filas.map(f => f[0]);
    assert.equal(skus.filter(s => s === 'CUB').length, 2); assert.ok(skus.includes('CAM')); assert.ok(!skus.includes('FILTRO')); assert.ok(!skus.includes('PAUSADA'));
    assert.deepEqual(d.otros, ['FILTRO']); assert.ok(d.leido);
    assert.equal((await llamar(api, { url: '/api/ml/sinventas?ver=stock' })).estado, 401);
});
