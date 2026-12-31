const test = require('node:test'), assert = require('node:assert');
const { preciosParaHoy } = require('../precios_hoy');
const f = (sku, x) => ({ sku, stock: 5, ventas: 1, precio: 100, minimo: 80, margen: 10, neto: 0.8, comparados: 5, rival: { precio: 121, vendidas: 3 }, hasta: 120, ganaCatalogo: false, visto: false, ...x });
const de = (l) => { const r = preciosParaHoy(l); return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.map(x => x.sku)])); };

test('separa pérdidas, subas y bajas, de lo más vendido a lo menos', () => {
    const baja = { hasta: null, bajarA: 95, quedaria: 4, rival: { precio: 96, vendidas: 1 } };
    assert.deepEqual(de([f('S1'), f('S2', { ventas: 9 }), f('P', { margen: -5, minimo: 106 }), f('B', baja)]), { pierden: ['P'], suben: ['S2', 'S1'], bajan: ['B'] });
    const r = preciosParaHoy([f('P', { margen: -5, minimo: 106.2 }), f('S')]);
    assert.equal(r.pierden[0].sugerido, 107); assert.equal(r.suben[0].sugerido, 120); assert.equal(r.suben[0].mas, 16);
});
test('deja afuera lo que no está firme', () => {
    const debil = { comparados: 1, rival: { precio: 121, vendidas: 0 } };
    assert.deepEqual(de([f('DEBIL', debil), f('CATALOGO', { ganaCatalogo: true }), f('POCO', { hasta: 102 }), f('VISTA', { visto: true }), f('SINSTOCK', { stock: 0 }),
        f('SINCOSTO', { margen: null }), f('SINRIVAL', { rival: null }), f('NOALCANZA', { margen: -9, minimo: 130 })]), { pierden: [], suben: [], bajan: [] });
    assert.deepEqual(de([f('A', { ...debil, rival: { precio: 121, gana: true } }), f('B', { ...debil, rival: { precio: 121, manual: true } })]).suben, ['A', 'B']);
    // Salir de una pérdida vale aunque haya un solo precio para comparar, o se gane el catálogo
    assert.deepEqual(de([f('P', { ...debil, margen: -5, minimo: 106, ganaCatalogo: true })]).pierden, ['P']);
});
