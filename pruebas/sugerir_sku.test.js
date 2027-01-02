const test = require('node:test'), assert = require('node:assert');
const { sugerir } = require('../api/_lib/sugerir_sku');
// Códigos y costos inventados
const L = (...x) => x.map(([codigo, detalle, costo = 100]) => ({ codigo, detalle: detalle + ` (${codigo})`, costo }));
const S = L(['SC1.01', '1* SCANIA P-124 DRO PAR'], ['SC1.03', '3* SCANIA P-124 DRO PAR'], ['SC2.03', '3* SCANIA 113 TRO PAR'], ['SC3.01', '1* SCANIA D/D TRO'], ['AC1.01', '1* M.B.ACTROS 8X4 T LARGO'], ['AC2.01', '1* M.B.ACTROS 8X4 T CORTO'],
    ['AC3.04', '4* ACTROS 8X4 1*EJE DRO'], ['AC4.04', '4* ACTROS 8X4 2*EJE DRO'], ['FO1.01', '1* SUP.F-C 1119 PAR'], ['FO1.02', '2* SUP.F-C 1119 PAR'], ['FO2.01', '1* F-C 1119 TRO PAR'], ['ST2.01', '1* IVECO STRALIS 6X4 T PA'], ['ST2.02', '2* IVECO STRALIS 6X4 T PA'], ['ST1.FXP', 'IVECO STRALIS 420 6X4 TRO', 1000], ['ST1.01', '1* IVECO STRALIS 420 TRO'], ['ST1.02', '2* IVECO STRALIS 420 TRO', 90], ['ST1.03', '3* IVECO STRALIS 420 TRO'], ['ST1.04', '4* IVECO STRALIS 420 TRO']);
const e = (titulo, precio = 200, sku = 'XX9.01') => sugerir({ titulo, sku, precio }, 'asicha', S);
test('elásticos: camión, modelo, hoja, lado, largo y eje', () => {
    for (const [t, c] of [['Elástico Parabólico Hoja 3 Delantero Scania P124', 'SC1.03'], ['Elástico Parabólico 3 Delantero Scania P124', 'SC1.03'], ['Elástico Hoja 3 Trasero Scania 113', 'SC2.03'], ['Elástico Hoja 1 Trasero Scania D/d', 'SC3.01'],
        ['Elástico 1ra Hoja Mercedes Actros 8x4 Largo', 'AC1.01'], ['Elástico Hoja 4 Mercedes Actros 8x4 1° Eje', 'AC3.04'], ['Elástico 1ra Hoja Suplementaria Ford Cargo 1119', 'FO1.01'], ['Elástico 1ra Hoja Trasera Ford Cargo 1119', 'FO2.01']]) assert.ok(String(e(t)).startsWith(c + ' ('), t + ' → ' + e(t));
});
test('elásticos: no inventa, y avisa del costo', () => {
    for (const t of ['Elástico Hoja 5 Delantero Scania P124', 'Elástico Hoja 3 Delantero Scania R280', 'Elástico Hoja 1 Volvo Fh', 'Elástico Hoja 2']) assert.equal(e(t), null, t);
    assert.match(e('Elástico Hoja 3 Delantero Scania P124', 80), /cuesta \$ 100\. Ojo: cuesta más que tu precio/); assert.doesNotMatch(e('Elástico Hoja 3 Delantero Scania P124', 150), /Ojo/);
    assert.match(e('Elástico Trasero Iveco Stralis 420 6x4'), /^ST1, falta confirmar qué hoja .*desde \$ 90/);
    assert.match(e('Elástico Trasero Iveco Stralis 420 6x4', 900), /^ST1\.FXP/);
    assert.match(e('Elástico Completo Suplementario Ford Cargo 1119', 150), /^FO1\.01 \+ FO1\.02 .*suman \$ 200\. Ojo/);
});
test('cubiertas y repuestos', () => {
    const l = [['10', '215/50R17 P SPORT 2 95W XL FIREMAX'], ['11', '215/50R17 XL 95W FM601 FIREMAX'], ['12', '215/65 R16 MH15 98H MARSHAL'], ['13', '215/65R17 HS52 99V KUMHO']].map(([codigo, detalle]) => ({ codigo, detalle, costo: 50 })), c = (titulo) => sugerir({ titulo, sku: '9', precio: 100 }, 'stock', l);
    assert.match(c('Neumático 215/50r17 95w Potentia Sport 2 Firemax W'), /^10 /); assert.match(c('Neumático Firemax Fm601 215/50 R17'), /^11 /);
    assert.equal(c('Neumático Marshal 215/65r17 Mh15 99v Calidad Y Rendimiento'), null);
    const r = sugerir({ titulo: 'Articulacion Axial Precap - Auto', sku: '1-50', precio: 100 }, 'etman', [], [{ codigo: '50', detalle: 'PARRILLA DE SUSPENSION X 50', costo: 1 }, { codigo: '50', detalle: 'AXIAL PRECAP 50', costo: 2 }].filter(f => /AXIAL/.test(f.detalle)));
    assert.match(r, /AXIAL PRECAP/);
});
