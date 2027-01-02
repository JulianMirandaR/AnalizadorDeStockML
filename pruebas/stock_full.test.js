// Auditoría stock: lo que está en Full no se compara con los depósitos propios
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path');
const { baseNueva, mlSimulado, llamar } = require('./simulado');
const db = require('../api/_lib/db'), cuentas = require('../api/_lib/cuentas');
const { correr, CFG } = require('../tareas/diario');
CFG.esperaBase = 1;
const app = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const desde = app.indexOf('// Un SKU puede tener varias publicaciones'), hasta = app.indexOf('const alEntrarNuevos');
assert.ok(desde > 0 && hasta > desde);
const { mapaMlNuevos, sinFull } = new Function('normSkuMl', app.slice(desde, hasta) + '; return { mapaMlNuevos, sinFull };')(s => String(s || '').trim().toUpperCase());

test('la revisión separa el stock de Full y pide cada producto una vez', async () => {
    await baseNueva(); const M = mlSimulado();
    await cuentas.guardar({ user_id: 100, access_token: 'at-100', refresh_token: '100:rt0', expires_in: 21600 }, 'C');
    const full = { shipping: { free_shipping: true, logistic_type: 'fulfillment' } };
    M.productos = { U1: [{ type: 'meli_facility', quantity: 1 }], U2: [{ type: 'meli_facility', quantity: 3 }, { type: 'selling_address', quantity: 4 }] };
    M.item(100, 'MLA1', { ...full, available_quantity: 1, user_product_id: 'U1' });
    M.item(100, 'MLA2', { ...full, available_quantity: 1, user_product_id: 'U1' });
    M.item(100, 'MLA3', { ...full, available_quantity: 7, user_product_id: 'U2' });
    M.item(100, 'MLA4', { ...full, available_quantity: 2, user_product_id: 'U404' });
    M.item(100, 'MLA5', { available_quantity: 6 });
    await correr({ log: () => {} });
    const f = await db.q('select mla, stock, propio from publicaciones order by mla');
    assert.deepEqual(f.map(x => [x.stock, x.propio]), [[1, 0], [1, 0], [7, 4], [2, null], [6, 6]]);
    assert.equal(M.pedidos.filter(p => p === '/user-products/U1/stock').length, 1);
    const r = await llamar(require('../api/ml/sinventas'), { url: '/api/ml/sinventas?ver=stock', cookie: 'ml_auth=' + db.firmar({ uid: 100, hasta: Date.now() + 60000 }) });
    assert.deepEqual(JSON.parse(r.cuerpo).filas.map(x => x[3]), [0, 0, 4, null, 6]);
});
test('la pantalla compara sin Full', () => {
    const m = mapaMlNuevos([['a', 1, 'A', 0], ['A', 1, 'A', 0], ['B', 7, 'B', 4], ['C', 1, 'C', null], ['D', 5, 'D', null]]);
    assert.deepEqual(m.A, { title: 'A', stock: 0, full: 1 }); assert.deepEqual(m.B, { title: 'B', stock: 4, full: 3 });
    assert.deepEqual(sinFull(m.C, { stock: 0, fullStock: 1 }, 1), { stock: 0, full: 1 }); // sin detalle: columna ML Full
    assert.deepEqual(sinFull(m.D, { stock: 5, fullStock: 3 }, 1), { stock: 5, full: 0 }); // ya coincide
    assert.deepEqual(sinFull(m.C, undefined, 1), { stock: 1, full: 0 });
    assert.deepEqual(sinFull(m.D, { stock: 6, fullStock: -4 }, 1), { stock: 5, full: 0 }); // Full negativo en el Excel
});
