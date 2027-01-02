const test = require('node:test'), assert = require('node:assert'), zlib = require('node:zlib');
const { Readable } = require('node:stream');
const { baseNueva } = require('./simulado');
const db = require('../api/_lib/db'), C = require('../api/_lib/costos'), { interpretar } = require('../costos');
const api = require('../api/ml/listas');
// Descuentos inventados: los reales no van en el repositorio, que es público
const REGLAS = { factores: [0.5, 0.9], extra: 0.8, marcas: ['SKF', 'Gates'] };
const hojaEtman = { filas: [['Producto', 'Cod Etman', 'Lista Venta 1', 'Lista Venta 2', 'Precio Etman', 'Sistema', 'Marca'],
    ['DISCO FREMAX BD-1', 'BD-1', 1, 0, 1000, 'F', 'FREMAX'], ['BOMBA SKF 77', '77', 1, 0, 2000, 'F', 'SKF Vertevo'], ['BOMBA SKF 88', '88', 1, 0, 2000, 'F', 'SKF Vertevo'], ['CABLE FREMEC 77', '77', 1, 0, 100, 'F', 'FREMEC'],
    ['BOMBA SKF VK 1 A', 'VK 1 A', 1, 0, 3000, 'F', 'SKF'], ['JUEGO DE TUBOS X', 'JT5', 1, 0, 500, 'F', 'CROSS']] };
const lista = (id, filas, reglas = null) => ({ proveedor: id, filas, reglas });
const pub = (sku, titulo = 'Algo', precio = 1) => ({ mla: 'M', sku, titulo, precio });
async function pedir(op = {}) {
    const req = Readable.from(op.cuerpo ? [zlib.gzipSync(JSON.stringify(op.cuerpo))] : []);
    Object.assign(req, { method: op.cuerpo ? 'POST' : 'GET', url: '/api/ml/listas', headers: { cookie: op.sin ? '' : 'ml_auth=' + db.firmar({ uid: op.uid || 100, hasta: Date.now() + 1e6 }) } });
    const r = {}; const res = { setHeader() {}, getHeader() {}, end(t) { r.cuerpo = JSON.parse(t); } };
    await api(req, res); r.estado = res.statusCode; return r;
}
test('reconoce los tres formatos y toma la columna correcta', () => {
    assert.deepEqual(interpretar([hojaEtman]).filas[0], ['BD-1', 1000, 'FREMAX', 'DISCO FREMAX BD-1']);
    const s = interpretar([{ filas: [['SKU', 'Descripción', 'Costo s/IVA', 'Precio venta s/IVA'], [60610, 'Neumático', 100.5, 900], ['X', 'Sin costo', '', 5]] }]);
    assert.deepEqual([s.id, s.filas], ['stock', [['60610', 100.5, '', 'Neumático']]]);
    const cab = (x) => ['CODIGO', 'DESCRIPCION', 'USD', 'Costo con descuento sin iva', x, 'Precio Final'];
    const a = interpretar([{ filas: [cab('Costo final con IVA'), ['ACO1', 'PINCEN (GANCHO)', 1, 2, 3, 4], ['MR1', 'AXOR (6X4) TRO', 1, 2, 3, 4]] }, { filas: [cab('Costo Final C/IVA'), ['BRA1', '1* BENZ (MB275.01)', 1, 2, 50, 4]] }]);
    assert.equal(a.id, 'asicha'); assert.deepEqual(a.filas.map(f => [f[0], f[1]]), [['ACO1', 3], ['MR1', 3], ['BRA1', 50], ['MB275.01', 50]]);
    assert.equal(interpretar([{ filas: [['Hola', 'Precio'], [1, 2]] }]), null);
});
test('calcula el costo: descuentos, extra por marca e IVA', () => {
    assert.equal(C.costoDe('etman', ['a', 1000, 'FREMAX'], REGLAS), 544.5);
    assert.equal(C.costoDe('etman', ['a', 1000, 'SKF Vertevo'], REGLAS), 435.6);
    assert.equal(C.costoDe('etman', ['a', 1000, 'SKF'], null), null);
    assert.equal(C.costoDe('stock', ['a', 100, '']), 121); assert.equal(C.costoDe('asicha', ['a', 100, '']), 100);
});
test('unidades según el SKU o el título', () => {
    for (const [t, n] of [['Kit 2 Discos De Freno', 2], ['Kit X4 Bujias', 4], ['Kit De 4 Bujias', 4], ['Bujia Ngk X10 Moto', 10], ['4 Bujias De Precalentamiento', 4], ['Kit Bujía Encendido 10 U', 10],
        ['Juego Bocallaves 23 Pzas', 1], ['Disco Bmw X4 2.0', 1], ['Neumático 205/55r16 91h', 1], ['Pastilla Hilux 4x4', 1], ['Bujía Renault Kangoo 1.6 16v', 1], ['Kit De Embrague Fiat', 1]]) assert.equal(C.unidadesTitulo(t), n, t);
    assert.deepEqual(C.partirSku('kitx4-29104'), { codigo: '29104', cant: 4 }); assert.deepEqual(C.partirSku('FRI84764-x2'), { codigo: 'FRI84764', cant: 2 });
});
test('cruza por SKU, prefijo de marca y kits, y no adivina', () => {
    const l = [lista('etman', interpretar([hojaEtman]).filas, REGLAS), lista('stock', [['29104', 100, '', 'Neumático']]), lista('asicha', [['MB275.01', 50, 'ASICHA', 'Hoja']])];
    const pubs = [pub('721-VK 1 A'), pub('721-88'), pub('721-77'), pub('617-BD-1', 'Kit 2 Discos'), pub('kitx4-29104'), pub('MB27501'), pub('812-JT5', 'Juego X2 tubos'), pub('999-77'), pub('77'), pub('LT-29104'), pub('29104@29104', 'Kit 2 cubiertas'), pub(null)];
    const r = C.cruzar(pubs, l);
    assert.deepEqual(r.map(x => x.falta || [x.prov, x.cant, x.costo]), [['etman', 1, 1307], ['etman', 1, 871], ['etman', 1, 871], ['etman', 2, 1089], ['stock', 4, 484], ['asicha', 1, 50], ['etman', 1, 272],
        'Código repetido', 'Sin lista', 'Sin lista', ['stock', 1, 242], 'Sin SKU']);
    assert.deepEqual(C.cruzar([pub(' '), pub('@'), pub('-')], l).map(x => x.falta), ['Sin SKU', 'Sin SKU', 'Sin SKU']);
    assert.equal(C.cruzar([pub('617-BD-1')], [lista('etman', l[0].filas)])[0].falta, 'Faltan los descuentos');
    const cargos = { impuestos: 0.03, cupones: 0.02 }, g = (precio, x) => C.ganancia({ precio, comision: 0.13, cuotas: 0.07, cargoFijo: 0, envio: 10, ...x }, 100, cargos);
    assert.deepEqual(g(200), { cargos: 60, queda: 40, minimo: 147 }); assert.equal(g(200, { envio: null }), null); assert.equal(g(147).queda, 0);
    assert.deepEqual([90, 140, 150, 200, 700, 30].map(p => C.grupoDe(p, { costo: 100 }, g(p))), ['pierde', 'pierde', 'poco', 'bien', 'dudoso', 'dudoso']);
    assert.equal(C.grupoDe(200, { costo: 100 }, null), 'medir');
});
test('subir, reemplazar, pedir confirmación si parece otro archivo y proteger el acceso', async () => {
    await baseNueva();
    await db.q("insert into publicaciones (mla, uid, sku, titulo, precio, stock, estado, actualizada) values ('MLA1', 100, 'A1', 'Neumático', 100, 3, 'active', now())");
    const filas = Array.from({ length: 10 }, (_, i) => ['A' + i, 100, '', 'P']), subir = (f, x) => pedir({ cuerpo: { proveedor: 'stock', archivo: 'a.xlsx', filas: f, ...x } });
    assert.equal((await subir(filas)).cuerpo.guardada, 10);
    let d = (await pedir()).cuerpo, f = Object.fromEntries(d.campos.map((c, i) => [c, d.filas[0][i]]));
    assert.deepEqual([f.costo, f.grupo, f.prov], [121, 'pierde', 'stock']);
    const r = (await subir(filas.map(x => [x[0], 110, '', 'P']))).cuerpo; assert.equal(r.cambio.suben, 10);
    assert.match((await subir(filas.slice(0, 3))).cuerpo.confirmar, /3 productos/);
    assert.equal((await pedir()).cuerpo.listas[0].productos, 10);
    assert.equal((await subir(filas.slice(0, 3), { confirmar: true })).cuerpo.guardada, 3);
    assert.equal((await pedir({ cuerpo: { proveedor: 'etman', reglas: REGLAS } })).estado, 200);
    assert.deepEqual((await pedir()).cuerpo.listas.find(x => x.id === 'etman').reglas, REGLAS);
    assert.equal((await pedir({ cuerpo: { proveedor: 'etman', reglas: { factores: ['a'], extra: 1, marcas: [] } } })).estado, 400);
    assert.equal((await pedir({ cuerpo: { proveedor: 'constructor', filas } })).estado, 400);
    assert.equal((await pedir({ cuerpo: { cargos: { impuestos: 0.04, cupones: 0.01 } } })).estado, 200); assert.deepEqual((await pedir()).cuerpo.cargos, { impuestos: 0.04, cupones: 0.01 });
    assert.equal((await pedir({ cuerpo: { cargos: { impuestos: 3, cupones: 0 } } })).estado, 400);
    assert.equal((await pedir({ sin: true })).estado, 401); assert.equal((await pedir({ uid: 999, cuerpo: { proveedor: 'stock', filas } })).estado, 401);
});

test('kits de a dos, costos dudosos y correcciones a mano', async () => {
    const et = (d) => lista('etman', [['K1', 100, 'M', d]], { factores: [1], extra: 1, marcas: [] }), uno = (l, p, c) => C.cruzar([{ ...p, mla: 'MLA1' }], [l], c)[0];
    const v = (x) => [x.cant, x.costo, x.duda || null];
    assert.deepEqual(v(uno(et('ESPIRAL - RESORTE'), pub('7-K1', 'Kit Espiral Resorte - Fiat', 400))), [2, 242, null]);
    assert.deepEqual(v(uno(et('DISCO DE FRENO'), pub('7-K1', 'Disco De Freno Fiat', 400))), [1, 121, 'Parece traer más de una unidad']);
    assert.equal(uno(et('DISCO DE FRENO'), pub('7-K1', 'Disco De Freno Fiat', 200)).duda, null);
    assert.equal(uno(et('KIT DE DISTRIBUCION'), pub('7-K1', 'Kit De Distribucion', 900)).duda, null);
    assert.equal(C.unidadesTitulo('Kits 2 Discos De Freno'), 2);
    assert.match(uno(lista('stock', [['1', 100, '', '205/50R17 P SPORT']]), pub('1', 'Neumático 215 50 R17 95w', 200)).duda, /205\/50 R17/);
    assert.equal(uno(lista('stock', [['1', 100, '', '215/50R17 X']]), pub('1', 'Neumático 215/50/17', 200)).duda, null);
    assert.match(uno(lista('asicha', [['A', 100, '', '2* F-100 DRO']]), pub('A', 'Elástico 3ra Hoja', 200)).duda, /hoja 2/);
    assert.equal(C.grupoDe(400, { costo: 121, duda: 'x' }, { queda: 90 }), 'dudoso');
    assert.deepEqual(v(uno(et('BUJIA'), pub('7-K1', 'Bujía', 900), { MLA1: { cant: 4, unidad: null } })), [4, 484, null]);
    assert.deepEqual(v(uno(et('BUJIA'), pub('ZZ', 'Otra', 900), { MLA1: { cant: 2, unidad: 50.5 } })), [2, 101, null]);

    await baseNueva();
    await db.q("insert into publicaciones (mla, uid, sku, titulo, precio, stock, estado, actualizada) values ('MLA1', 100, 'NO', 'Algo', 300, 3, 'active', now()), ('MLA2', 100, 'NO', 'Algo', 300, 3, 'active', now())");
    const ver = async () => { const d = (await pedir()).cuerpo; return d.filas.map(f => f[d.campos.indexOf('costo')]); }, corr = (c) => pedir({ cuerpo: { correccion: c } });
    assert.equal((await corr({ mla: 'MLA1', cant: 2, unidad: 70 })).estado, 200); assert.equal((await corr({ mla: 'MLA2', cant: 1, unidad: 90 })).estado, 200);
    assert.deepEqual(await ver(), [140, 90]);
    assert.equal((await corr({ mla: 'MLA1', borrar: true })).estado, 200); assert.deepEqual(await ver(), [null, 90]);
    for (const c of [{ mla: 'x', cant: 1 }, { mla: 'MLA1', cant: 0 }, { mla: 'MLA1', cant: 1.5 }, { mla: 'MLA1', cant: 1, unidad: -3 }, { mla: '__proto__', cant: 1 }]) assert.equal((await corr(c)).estado, 400);
    assert.equal((await pedir({ sin: true, cuerpo: { correccion: { mla: 'MLA1', cant: 1 } } })).estado, 401);
});
test('SKU de otro producto: compara camión, modelo, hoja, medida y pieza, y solo avisa si las dos partes lo dicen', () => {
    const { diferencia } = require('../api/_lib/mismo_producto'), d = (...a) => (diferencia(...a) || {}).texto || null;
    for (const [t, l, e] of [['Elástico Hoja 3 Delantero Scania P124', '2* F-100 2000 4X4 DRO (FO870.02)', /Scania y tu lista Ford/], ['Elástico 2da Hoja Ford Cargo 914', '2* VW DELIBERY 11-180', /Ford y tu lista Volkswagen/],
        ['Elástico Trasero Iveco Stralis 420', '3* IVECO DAILY CITY', /Stralis y tu lista Daily/], ['Elástico 1ra Hoja Axor', '3* MB AXOR 2036', /hoja 1 y tu lista hoja 3/], ['Elástico Completo Ford Cargo', '4* SUP.F-14000', /completo/]]) assert.match(d(t, 'asicha', l), e);
    for (const [t, l] of [['Elástico 2do M.b. Axor 4x2 2036/41', '2* MB AXOR 4X22036/41 TRO (MB2020.02)'], ['Elastico 1ra Hoja Accelo 9 Tn', '1* M.B.ACCELO 9T'], ['Elástico Hoja 11 Iveco Astra', '11* IVECO ASTRA 6X4'], ['Elástico Volkswagen 22.220', 'F-CARGO / VW TITAN (6X4)'],
        ['Elástico Hoja 3 Iveco Eurotrakker', '3* EUROTRAK.671 950'], ['Elástico 1ra Hoja Ford Courier', '1* F-COURIER TRO'], ['Elástico 2da Hoja Tipo Boero', '2* SUSP. TIPO BOERO'], ['Elástico 1ra Hoja Iveco Eurocargo', '1* IVECO EUROCARGO']]) assert.equal(d(t, 'asicha', l), null, t);
    assert.match(d('Neumático 215/65r17 Mh15', 'stock', '215/65 R16 MH15'), /R17 y tu lista 215\/65 R16/); assert.equal(d('Neumático 205 45 Z R16', 'stock', '205/45R16 87W'), null);
    assert.match(d('Articulacion Axial Precap', 'etman', 'PARRILLA DE SUSPENSION CTC'), /axial y tu lista parrilla/); assert.equal(d('Bomba De Embrague Silent', 'etman', 'CILINDRO DE EMBRAGUE'), null); assert.equal(d('Óptica Vic', 'etman', 'ILUMINACION'), null);
});
test('SKU de otro producto: grupo propio, código hermano y confirmación de la persona', () => {
    const l = [lista('asicha', [['MB10.01', 100, '', '1* MB AXOR (MB10.01)'], ['MB10.05', 100, '', '5* MB AXOR (MB10.05)']])], p = pub('MB10.01', 'Elástico 5ta Hoja Mercedes Axor', 200);
    const [x] = C.cruzar([p], l); assert.equal(x.sugerido, 'MB10.05 (5* MB AXOR), cuesta $ 100'); assert.equal(C.grupoDe(200, x, null), 'otro');
    const [y] = C.cruzar([p], l, { M: { cant: 1, unidad: null } }); assert.equal(y.otro, false); assert.equal(y.duda, null); assert.notEqual(C.grupoDe(200, y, { queda: 50 }), 'otro');
    assert.equal(C.cruzar([pub('MB10.01', 'Elástico 3ra Hoja Mercedes Axor', 200)], l)[0].sugerido, null);
});
