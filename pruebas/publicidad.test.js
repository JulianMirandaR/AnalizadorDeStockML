const test = require('node:test'), assert = require('node:assert');
const { baseNueva, mlSimulado, orden, llamar } = require('./simulado');
const db = require('../api/_lib/db'), cuentas = require('../api/_lib/cuentas'), costos = require('../api/_lib/costos');
const { correr, CFG } = require('../tareas/diario');
const { analizar, listar } = require('../api/_lib/publicidad'), api = require('../api/ml/sinventas');
CFG.esperaBase = 1;
const camp = (id, objetivo, estado = 'active') => ({ id, nombre: 'C' + id, estado, objetivo, presupuesto: 1, gasto: 1000, venta: 1, unidades: 1 });
const an = (mla, campana, clics, gasto, unidades, venta, extra) => ({ mla, campana, estado: 'active', titulo: mla, precio: 1000, marca: 'Marca', clics, gasto, unidades, venta, organicas: 0, ...extra });
// Lo que queda después de cargos es 80% del precio menos el costo
const pub = (mla, m, extra) => ({ mla, titulo: mla, precio: 1000, queda: 10 * m, minimo: 1000 - 10 * m / 0.8, stock: 5, vendidas: 0, prov: 'x', categoria: 'c', ...extra });

test('propone sacar, subir precio, mover, agregar o dejar', () => {
    const CS = [camp(1, 3), camp(2, 6), camp(3, 5, 'paused')];
    const A = [an('PIERDE', 1, 100, 100, 4, 4000), an('LEJOS', 1, 100, 100, 4, 4000), an('NADA', 1, 200, 500, 0, 0), an('BAJA', 2, 100, 200, 4, 4000), an('SUBE', 1, 100, 60, 6, 6000),
        an('OK', 2, 100, 100, 6, 6000), an('POCO', 1, 3, 5, 0, 0), an('SC', 1, 3, 5, 0, 0), an('PAUSA', 3, 9, 5, 0, 0), an('HOLD', 1, 9, 5, 1, 1000, { estado: 'hold' })];
    const P = [pub('PIERDE', -1), pub('LEJOS', -30), pub('NADA', 20), pub('BAJA', 4), pub('SUBE', 20), pub('OK', 20), pub('POCO', 20), pub('SC', 0, { queda: null }), pub('PAUSA', 2), pub('NUEVA', 20, { titulo: 'x marca', vendidas: 4 }), pub('JUSTA', 3, { vendidas: 9 }), pub('SINSTOCK', 20, { vendidas: 4, stock: 0 })];
    const r = analizar(A, CS, P), g = Object.fromEntries(r.filas.map(f => [f.mla, f]));
    assert.deepEqual(Object.fromEntries(r.filas.map(f => [f.mla, f.grupo])), { PIERDE: 'precio', LEJOS: 'sacar', NADA: 'sacar', BAJA: 'mover', SUBE: 'mover', OK: 'bien', POCO: 'esperar', SC: 'sincosto', PAUSA: 'detenido', HOLD: 'detenido', NUEVA: 'agregar' });
    // Con el precio sugerido: 80% del precio − costo (810) = la publicidad (2,5% de la venta)
    assert.ok(Math.abs(0.8 * g.PIERDE.sugerido - 810 - 0.025 * g.PIERDE.sugerido) < 1, String(g.PIERDE.sugerido));
    assert.equal(g.BAJA.destino, 'C1'); assert.equal(g.SUBE.destino, 'C2'); assert.equal(g.NUEVA.destino, 'C2');
    assert.equal(g.PIERDE.resultado, -140); assert.equal(g.SC.resultado, null);
    assert.equal(r.campanas[r.campanas.length - 1].estado, 'paused');
    assert.deepEqual(analizar([], [], P).filas, []);
});

test('la revisión diaria lee la publicidad (más de una página) y la pantalla la recibe', async () => {
    await baseNueva(); const M = mlSimulado();
    for (const uid of [100, 200]) await cuentas.guardar({ user_id: uid, access_token: 'at-' + uid, refresh_token: uid + ':rt0', expires_in: 21600 }, 'C' + uid);
    M.item(200, 'MLA9'); M.item(100, 'MLA1'); M.ordenes[100] = [orden(1, 'MLA1', 3, 2)];
    const ad = (i, cost, status = 'active') => ({ item_id: 'MLA' + i, campaign_id: 7, status, title: 't', price: 100, metrics: { cost, clicks: 10, prints: 1, total_amount: 0, units_quantity: 0, organic_units_quantity: 0 } });
    M.ads = { 100: { campaigns: [{ id: 7, name: 'Uno', status: 'active', acos_target: 5, daily_budget: 10, metrics: { cost: 5, total_amount: 0, units_quantity: 0 } }],
        ads: [...Array.from({ length: 620 }, (_, i) => ad(i + 1, i < 3 ? 5 : 0)), ad(900, 8, 'hold'), ad(901, 0, 'idle')] } };
    await costos.preparar();
    assert.deepEqual(await correr({ log: () => {} }), ['completa', 'completa']); // la cuenta sin permiso no frena nada
    const d = await listar(100);
    assert.equal(d.filas.length, 621); assert.equal(d.campanas[0].nombre, 'Uno'); assert.match(d.hasta, /^\d{4}-\d\d-\d\d$/);
    assert.deepEqual(await listar(200), { sinDatos: true });
    // Si un día ML falla, queda lo anterior
    M.fallas['/product_ads/'] = { veces: 99, estado: 400 };
    await correr({ log: () => {}, forzar: true }); assert.equal((await listar(100)).filas.length, 621);
    const cookie = 'ml_auth=' + db.firmar({ uid: 100, hasta: Date.now() + 1e6 });
    const r = await llamar(api, { url: '/api/ml/sinventas?ver=publicidad', cookie }); assert.equal(r.estado, 200); assert.equal(JSON.parse(r.cuerpo).filas.length, 621);
    assert.equal((await llamar(api, { url: '/api/ml/sinventas?ver=publicidad' })).estado, 401);
});

test('compara el precio sugerido con la competencia', () => {
    const { compararCompetencia: c } = require('../publicidad'), hoy = new Date('2026-12-31T12:00:00'), x = (precio, vendedor, fecha = '2026-12-28') => ({ precio, vendedor, fecha });
    assert.deepEqual(c(100, [x(90, 'A'), x(120, 'B'), x(130, 'C')], hoy), { desde: 90, vendedores: 3, fecha: '2026-12-28', lugar: true });
    assert.equal(c(100, [x(90, 'A'), x(95, 'B'), x(130, 'C')], hoy).lugar, false);
    // Cuenta vendedores, no publicaciones, y toma la fecha más vieja usada
    assert.deepEqual(c(100, [x(90, 'A'), x(200, 'A'), x(300, 'A'), x(95, 'B', '2026-12-22')], hoy), { desde: 90, vendedores: 2, fecha: '2026-12-22', lugar: false });
    assert.equal(c(100, [x(120, 'A', '2026-12-10'), x(0, 'B'), { precio: 5, vendedor: 'C' }, null], hoy), null);
    assert.equal(c(100, undefined, hoy), null); assert.equal(c(null, [x(90, 'A')], hoy).lugar, null);
});

test('aviso de Inicio: solo anuncios que gastan, pierden y tienen algo para hacer', () => {
    const { anunciosQuePierden: a } = require('../publicidad'), f = (mla, grupo, gasto, resultado) => ({ mla, grupo, gasto, resultado });
    const r = a([f('A', 'sacar', 10, -5), f('B', 'subir', 10, -20), f('C', 'esperar', 10, -90), f('D', 'detenido', 10, -90), f('E', 'mover', 10, 3), f('F', 'precio', 0, -90), f('G', 'sincosto', 10, null), f('H', 'precio', 5, -7)]);
    assert.deepEqual(r.lista.map(x => x.mla), ['B', 'H', 'A']); assert.equal(r.pierden, 32);
    assert.deepEqual(a([]).lista, []);
});
