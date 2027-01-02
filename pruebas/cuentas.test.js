// Con las dos cuentas conectadas, lo que se hace o se ve en una no toca la otra
const test = require('node:test'), assert = require('node:assert'), zlib = require('node:zlib'), { Readable } = require('node:stream');
const { baseNueva, mlSimulado } = require('./simulado');
const db = require('../api/_lib/db'), cuentas = require('../api/_lib/cuentas'), costos = require('../api/_lib/costos');
const { correr, CFG } = require('../tareas/diario');
const api = { listas: require('../api/ml/listas'), sinventas: require('../api/ml/sinventas'), resumen: require('../api/ml/resumen'), status: require('../api/ml/status') };
CFG.esperaBase = 1;
const T = 'Neumático Marca 205/45 R17 Modelo';

// La sesión es siempre la de la cuenta 100; cuenta: la elegida en el menú
async function pedir(cual, { q = '', cuenta, cuerpo } = {}) {
    const req = Readable.from(cuerpo ? [zlib.gzipSync(JSON.stringify(cuerpo))] : []);
    Object.assign(req, { method: cuerpo ? 'POST' : 'GET', url: '/api/ml/' + cual + q, headers: { host: 'x.test', cookie: 'ml_auth=' + db.firmar({ uid: 100, hasta: Date.now() + 1e6 }), ...(cuenta ? { 'x-cuenta': String(cuenta) } : {}) } });
    const r = { h: {} }, res = { statusCode: 200, setHeader(k, v) { r.h[k] = v; }, getHeader: (k) => r.h[k], end(t) { r.d = JSON.parse(t); } };
    await api[cual](req, res); r.estado = res.statusCode; return r;
}
async function armar() {
    await baseNueva(); const M = mlSimulado(); M.permitirPrecios = true;
    for (const uid of [100, 200]) await cuentas.guardar({ user_id: uid, access_token: 'at-' + uid, refresh_token: uid + ':rt0', expires_in: 21600 }, 'C' + uid);
    const sku = { attributes: [{ id: 'SELLER_SKU', value_name: 'A1' }] };
    M.item(100, 'MLA1', { title: T, price: 1000, catalog_product_id: 'MLA900', ...sku, cat: ['competing', 850, 'MLA2', 900], otras: [[900, T, 1], [1200, T + ' b', 1]] });
    M.item(200, 'MLA2', { title: T, price: 900, catalog_product_id: 'MLA900', ...sku, cat: ['winning', 900, 'MLA2', 900] });
    await costos.preparar(); await costos.guardarLista('stock', 'x.xlsx', [['A1', 500, '', T]], true);
    await correr(); return M;
}
const mlas = (d) => d.filas.map(f => f[d.campos.indexOf('mla')]);

test('cada pantalla muestra solo la cuenta elegida', async () => {
    await armar();
    for (const [cuenta, mla] of [[100, 'MLA1'], [200, 'MLA2'], [undefined, 'MLA1']]) {
        for (const [cual, q] of [['listas', ''], ['sinventas', ''], ['sinventas', '?ver=calidad']]) assert.deepEqual(mlas((await pedir(cual, { q, cuenta })).d), [mla], `${cual}${q} ${cuenta}`);
        assert.deepEqual((await pedir('sinventas', { q: '?ver=competencia', cuenta })).d.skus.map(s => s.mlas), [[mla]]);
        const r = (await pedir('resumen', { cuenta })).d; assert.equal(r.cuenta, String(cuenta || 100));
        assert.deepEqual(r.cuentas.filter(c => c.resumen).map(c => c.uid), [String(cuenta || 100)]); assert.equal(r.cuentas.length, 2);
        assert.equal((await pedir('status', { cuenta })).d.userId, cuenta || 100);
    }
    // No somos competencia entre nosotros, aunque la otra cuenta gane el catálogo
    assert.deepEqual((await pedir('sinventas', { q: '?ver=competencia', cuenta: 100 })).d.skus[0].rivales.map(r => r[0]), [1200]);
});
test('no se puede cambiar el precio ni corregir el costo de una publicación de la otra cuenta', async () => {
    const M = await armar(), q = '?precio=MLA2&margen=0.3';
    assert.equal((await pedir('listas', { q, cuenta: 100 })).estado, 409);
    const { d } = await pedir('listas', { q, cuenta: 200 }); assert.ok(d.precio > 0);
    const precio = { mla: 'MLA2', margen: 0.3, costo: null, visto: { actual: d.actual, precio: d.precio } };
    for (const cuenta of [100, undefined]) assert.equal((await pedir('listas', { cuerpo: { precio }, cuenta })).estado, 409);
    assert.equal(M.escrituras, undefined);
    assert.equal((await pedir('listas', { cuerpo: { precio }, cuenta: 200 })).d.aplicado, true);
    assert.deepEqual(M.escrituras.map(e => e.p), ['/items/MLA2']); assert.equal(M.items.MLA1.price, 1000);
    assert.equal((await pedir('listas', { cuerpo: { correccion: { mla: 'MLA2', cant: 2 } }, cuenta: 100 })).estado, 400);
    assert.equal((await pedir('listas', { cuerpo: { correccion: { mla: 'MLA2', cant: 2 } }, cuenta: 200 })).estado, 200);
});
test('los impuestos se guardan por cuenta y parten de los que ya estaban', async () => {
    await armar();
    await db.q(`insert into listas_costos (proveedor, reglas) values ('cargos', '{"impuestos":0.05,"cupones":0}')`);
    const imp = async (cuenta) => (await pedir('listas', { cuenta })).d.cargos.impuestos;
    assert.deepEqual([await imp(100), await imp(200)], [0.05, 0.05]);
    await pedir('listas', { cuerpo: { cargos: { impuestos: 0.08, cupones: 0 } }, cuenta: 200 });
    assert.deepEqual([await imp(100), await imp(200)], [0.05, 0.08]);
    assert.equal((await costos.costoDePublicacion('MLA1')).cargos.impuestos, 0.05); assert.equal((await costos.costoDePublicacion('MLA2')).cargos.impuestos, 0.08);
});
test('una cuenta no habilitada se rechaza, y si se revoca una la otra sigue', async () => {
    const M = await armar();
    for (const cual of ['listas', 'sinventas']) assert.equal((await pedir(cual, { cuenta: 999 })).estado, 403);
    assert.equal((await pedir('resumen', { cuenta: 999 })).d.cuenta, '100');
    M.fallas['/users/me'] = { estado: 401, veces: 1 };
    const r = await pedir('status', { cuenta: 200 }); assert.equal(r.d.conectado, false); assert.equal(r.h['Set-Cookie'], undefined);
    assert.equal((await pedir('status', { cuenta: 100 })).d.conectado, true);
});
