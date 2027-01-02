// Stock de los depósitos propios: se sube en "Auditoría stock", se usa ahí y en "Sin ventas" (lo demás es dropshipping)
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), zlib = require('zlib'), { Readable } = require('stream');
const { baseNueva, mlSimulado, llamar } = require('./simulado');
const db = require('../api/_lib/db'), cuentas = require('../api/_lib/cuentas');
const { correr, CFG } = require('../tareas/diario');
CFG.esperaBase = 1;
const js = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
const desde = js.indexOf('function interpretarStock'), hasta = js.indexOf('async function enviarStock');
assert.ok(desde > 0 && hasta > desde);
const interpretar = new Function(js.slice(desde, hasta) + '; return interpretarStock;')();
const cookie = () => 'ml_auth=' + db.firmar({ uid: 100, hasta: Date.now() + 1e6 });
async function subir(stockPropio, sin) {
    const req = Readable.from([zlib.gzipSync(JSON.stringify({ stockPropio }))]);
    Object.assign(req, { method: 'POST', url: '/api/ml/listas', headers: { cookie: sin ? '' : cookie() } });
    return new Promise(ok => { const res = { statusCode: 200, setHeader() {}, end: (c) => ok({ estado: res.statusCode, d: JSON.parse(c) }) }; require('../api/ml/listas')(req, res); });
}
test('lee el Excel: suma depósitos sin Full y separa cubiertas de Lüsqtoff', () => {
    const r = interpretar([['Categoría', 'SKU', 'Descripción', 'Proveedor', 'UM', 'Stock Coronel Gil', 'Stock Santiago Marzo', 'Stock Santiago Marzo 1435', 'Stock Total', 'ML Full', 'En camino', 'Stock mínimo'],
        ['AUTO RADIAL', 60154, 'x', 'GUERRINI', 'UN', 3, 2, 1, 6, 9, 8, 7], ['OUTDOOR', 'MATLV-8B', 'x', 'TIENDA TECHNO SAS', 'UN', 5, 2, 8, 15, 0, 0, 0], ['REPUESTOS', 'R1', 'x', 'DISTRISUPER', 'UN', 4, 0, 0, 4, 0, 0, 0]]);
    assert.deepEqual(r, { cubiertas: [['60154', 6, 'x', 9]], lusqtoff: [['MATLV-8B', 15, 'x', 0]] });
    assert.equal(interpretar([['LINK', 'CODIGO', 'PRECIO USD'], ['a', 'b', 1]]), null);
});
test('muestra el stock propio, lo que no figura y lo que es dropshipping', async () => {
    await baseNueva(); const M = mlSimulado();
    await cuentas.guardar({ user_id: 100, access_token: 'at-100', refresh_token: '100:rt0', expires_in: 21600 }, 'C');
    const pub = (id, s, extra) => M.item(100, id, { attributes: [{ id: 'SELLER_SKU', value_name: s }], ...extra }), otra = { category_id: 'MLA1', title: 'Elástico Trasero' };
    pub('MLA1', '60154'); pub('MLA2', 'kitx4-60154'); pub('MLA3', '60155'); pub('MLA4', '99999');
    pub('MLA5', 'matlv-8b', { category_id: 'MLA1', title: 'Mate Lusqtoff' }); pub('MLA6', 'ZZZ', { category_id: 'MLA1', title: 'Taladro Lüsqtoff' }); pub('MLA7', 'MB1390FXP', otra); pub('MLA8', 'ld52-7', { category_id: 'MLA1', title: 'Desmalezadora sin marca' });
    await correr({ log: () => {} });
    const ver = async () => { const d = JSON.parse((await llamar(require('../api/ml/sinventas'), { url: '/api/ml/sinventas', cookie: cookie() })).cuerpo), i = (c) => d.campos.indexOf(c); return [Object.fromEntries(d.filas.map(f => [f[0], [f[i('stock')], f[i('origen')]]])), d.stockListas]; };
    assert.deepEqual((await ver())[0].MLA1, [null, 'falta']);
    assert.equal((await subir({ lista: 'cubiertas', archivo: 'a', filas: [['60154', 10]] }, true)).estado, 401);
    assert.equal((await subir({ lista: 'otra', filas: [['1', 1]] })).estado, 400); assert.equal((await subir({ lista: 'cubiertas', filas: [] })).estado, 400);
    assert.deepEqual((await subir({ lista: 'cubiertas', archivo: 'a.xlsx', filas: [['60154', 10, 'Cubierta', 3], [60155, -2]] })).d, { guardada: 2, conStock: 1 });
    await subir({ lista: 'lusqtoff', archivo: 'b.xlsx', filas: [['MATLV-8B', 15], ['LD52-7', 4], ['LD 527', 1]] });
    const [f, l] = await ver();
    assert.deepEqual(f, { MLA1: [10, 'propio'], MLA2: [2, 'propio'], MLA3: [0, 'propio'], MLA4: [null, 'falta'], MLA5: [15, 'propio'], MLA6: [null, 'falta'], MLA7: [null, 'drop'], MLA8: [5, 'propio'] });
    assert.deepEqual(l.map(x => [x.id, x.archivo, x.codigos, x.conStock]), [['cubiertas', 'a.xlsx', 2, 1], ['lusqtoff', 'b.xlsx', 3, 3]]);
    // Auditoría recibe las dos listas guardadas y cada publicación con la suya
    const a = JSON.parse((await llamar(require('../api/ml/sinventas'), { url: '/api/ml/sinventas?ver=stock', cookie: cookie() })).cuerpo);
    assert.deepEqual(a.filas.map(x => [x[0], x[4]]), [['60154', 'cubiertas'], ['kitx4-60154', 'cubiertas'], ['60155', 'cubiertas'], ['99999', 'cubiertas'], ['matlv-8b', 'lusqtoff'], ['ZZZ', 'lusqtoff'], ['ld52-7', 'lusqtoff']]);
    assert.deepEqual(a.otros, ['MB1390FXP']); assert.deepEqual(a.stockListas[0].filas, [['60154', 10, 'Cubierta', 3], ['60155', -2, '', 0]]);
});
