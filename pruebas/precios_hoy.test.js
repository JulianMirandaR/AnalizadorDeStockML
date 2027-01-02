const test = require('node:test'), assert = require('node:assert');
const { preciosParaHoy, casoDificil } = require('../precios_hoy');
const f = (sku, x) => ({ sku, stock: 5, ventas: 1, precio: 100, minimo: 80, margen: 10, neto: 0.8, comparados: 5, rival: { precio: 121, vendidas: 3 }, hasta: 120, ganaCatalogo: false, visto: false, ...x });
const de = (l) => { const r = preciosParaHoy(l); return Object.fromEntries(Object.entries(r).filter(([k]) => k !== 'dificiles').map(([k, v]) => [k, v.map(x => x.sku)])); };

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
test('las que no se arreglan subiendo: qué hacer con cada una', () => {
    // precio 100, se cobra el 80%: costo 88, mínimo 110, pierde 8
    const d = (x) => f('D', { margen: -8, minimo: 110, costo: 88, hasta: null, rival: { precio: 95, vendidas: 1 }, ...x }), tipo = (x) => (casoDificil(d(x)) || {}).tipo;
    assert.equal(tipo({ rival: null }), 'solo');
    assert.equal(tipo({ rival: null, hasta: 120 }), 'solo');   // el único precio es viejo: no puede quedar fuera de las dos listas
    assert.equal(tipo({ rival: { precio: 109 } }), 'parejo');
    assert.equal(tipo({ rival: { precio: 100 } }), 'comprar');   // costo 80: 9,1% menos
    assert.equal(tipo({}), 'dejar');                              // costo 76: 13,6% menos
    assert.equal(tipo({ minimo: 150 }), 'costo');
    assert.match(casoDificil(d({ rival: { precio: 100 } })).texto, /80 con IVA, 9,1% menos/);
    for (const x of [{ margen: 1 }, { margen: null }, { stock: 0 }, { hasta: 120 }]) assert.equal(casoDificil(d(x)), null);
    assert.equal(preciosParaHoy([d({}), d({ visto: true }), d({ hasta: 120, rival: { precio: 121 } })]).dificiles, 1);
});

test('medida en grande y lugar entre los demás', () => {
    const { partirMedida, reglaHtml } = require('../precios_hoy.js');
    assert.deepEqual(partirMedida('215/50R17 SPORT 95W'), { medida: '215/50 R17', resto: 'SPORT 95W' });
    assert.deepEqual(partirMedida('Cubierta 205/75 R16C Marca'), { medida: '205/75 R16C', resto: 'Cubierta Marca' });
    assert.equal(partirMedida('Kit 2 amortiguadores').medida, null);
    assert.equal(reglaHtml(100, []), '');
    assert.match(reglaHtml(100, [90, 120]), /1 más barato, desde \$\s90/);
    assert.match(reglaHtml(100, [110, 120]), /Sos el más barato\. Sigue \$\s110/);
    assert.match(reglaHtml(100, [100, 120]), /Igual que el más barato/);
});
