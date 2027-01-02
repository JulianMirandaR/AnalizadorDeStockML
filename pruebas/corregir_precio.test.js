const test = require('node:test'), assert = require('node:assert'), zlib = require('node:zlib');
const { Readable } = require('node:stream');
const { baseNueva, mlSimulado } = require('./simulado');
const db = require('../api/_lib/db'), cuentas = require('../api/_lib/cuentas'), costos = require('../api/_lib/costos');
const { numeroEscrito } = require('../corregir_precio'), api = require('../api/ml/listas');

async function pedir({ q = '', cuerpo, sin } = {}) {
    const req = Readable.from(cuerpo ? [zlib.gzipSync(JSON.stringify(cuerpo))] : []);
    Object.assign(req, { method: cuerpo ? 'POST' : 'GET', url: '/api/ml/listas' + q, headers: { cookie: sin ? '' : 'ml_auth=' + db.firmar({ uid: 100, hasta: Date.now() + 1e6 }) } });
    const r = {}; const res = { setHeader() {}, getHeader() {}, end(t) { r.d = JSON.parse(t); } };
    await api(req, res); r.estado = res.statusCode; return r;
}
const ver = (mla, margen, costo) => pedir({ q: `?precio=${mla}&margen=${margen}${costo ? '&costo=' + costo : ''}` });
const aplicar = (d, x = {}) => pedir({ cuerpo: { precio: { mla: d.mla, margen: 0.3, costo: null, visto: { actual: d.actual, precio: d.precio }, ...x } } });
async function armar() {
    await baseNueva(); const M = mlSimulado(); M.permitirPrecios = true;
    await cuentas.guardar({ user_id: 100, access_token: 'at-100', refresh_token: '100:rt0', expires_in: 21600 }, 'P');
    const pub = async (mla, extra = {}, uid = 100) => { M.item(uid, mla, { price: 19000, envio: 9000, ...extra }); await db.q(`insert into publicaciones (mla, uid, sku, titulo, precio, estado, actualizada) values ($1, $2, $3, 'Elastico', $4, 'active', now())`, [mla, uid, 'SKU-' + mla, M.items[mla].price]); };
    await costos.preparar();
    await costos.guardarLista('stock', 'x.xlsx', [['SKU-MLA1', 100000, '', 'Elastico']], true);   // 121.000 con IVA
    return { M, pub };
}

test('calcula el precio para ganar el margen elegido y lo aplica solo al confirmar', async () => {
    const { M, pub } = await armar(); await pub('MLA1');
    await db.q(`insert into resumenes (uid, dia, datos) values (100, current_date, '{"activas":1,"preciosRaros":[{"mla":"MLA1"},{"mla":"MLA9"}]}')`);
    const { d } = await ver('MLA1', 0.3);
    assert.equal(d.costo, 121000); assert.equal(d.actual, 19000);
    assert.ok(d.margen >= 0.3 && d.margen < 0.3001); assert.ok(Math.abs(d.precio - (157300 + 9000) / (1 - 0.13 - 0.031)) < 2);
    assert.equal(M.escrituras, undefined);
    const r = await aplicar(d); assert.equal(r.estado, 200); assert.equal(r.d.aplicado, true);
    assert.deepEqual(M.escrituras, [{ p: '/items/MLA1', b: { price: d.precio } }]);
    assert.deepEqual((await db.q(`select antes, despues from cambios where mla = 'MLA1'`)), [{ antes: '19000', despues: String(d.precio) }]);
    const [{ datos }] = await db.q('select datos from resumenes'); assert.deepEqual(datos, { activas: 1, preciosRaros: [{ mla: 'MLA9' }] });
});
test('con variantes manda todas', async () => {
    const { M, pub } = await armar(); await pub('MLA1', { variations: [{ id: 7, price: 19000 }, { id: 8, price: 19000 }] });
    const { d } = await ver('MLA1', 0.3); await aplicar(d);
    assert.deepEqual(M.escrituras[0].b, { variations: [{ id: 7, price: d.precio }, { id: 8, price: d.precio }] });
});
test('no escribe nada si algo no cierra', async () => {
    const { M, pub } = await armar(); await pub('MLA1'); await pub('MLA2', { promo: 15000 }); await pub('MLA3', {}, 999); await pub('MLA4', { status: 'paused' });
    const { d } = await ver('MLA1', 0.3);
    M.items.MLA1.price = 20000; assert.equal((await aplicar(d)).estado, 409); M.items.MLA1.price = 19000;
    assert.equal((await aplicar(d, { margen: 0.5 })).estado, 409);
    assert.equal((await aplicar(d, { visto: null })).estado, 409);
    const promo = (await ver('MLA2', 0.3, 50000)).d; assert.equal(promo.promo, true); assert.match((await aplicar(promo, { costo: 50000 })).d.error, /promoción/);
    assert.equal((await ver('MLA3', 0.3)).estado, 404);
    assert.equal((await aplicar((await ver('MLA4', 0.3, 50000)).d, { costo: 50000 })).estado, 409);
    for (const m of ['-0.1', '9', 'x', '']) assert.equal((await ver('MLA1', m)).estado, 400);
    assert.equal((await ver('MLA1', 0.3, -5)).estado, 400); assert.equal((await ver("MLA1'", 0.3)).estado, 400);
    assert.equal((await pedir({ q: '?precio=MLA1&margen=0.3', sin: true })).estado, 401);
    assert.equal((await pedir({ cuerpo: { precio: { mla: 'MLA1' } }, sin: true })).estado, 401);
    assert.equal(M.escrituras, undefined);
});
test('sin costo lo pide, y los rechazos de ML se explican', async () => {
    const { M, pub } = await armar(); await pub('MLA5'); await pub('MLA1', { automatico: true });
    assert.equal((await ver('MLA5', 0.3)).d.falta, true);
    assert.equal((await ver('MLA5', 0.3, 50000)).d.costo, 50000);
    const { d } = await ver('MLA1', 0.3); assert.match((await aplicar(d)).d.error, /precio automático/);
    M.items.MLA1.automatico = false; M.sinPermiso = true; assert.match((await aplicar(d)).d.error, /permiso/);
    assert.equal(M.items.MLA1.price, 19000); assert.equal((await db.q('select * from cambios')).length, 0);
});
test('si la comisión fija cambia por tramo, nunca queda menos margen que el elegido', async () => {
    const { M, pub } = await armar(); await pub('MLA5', { envio: 0 });
    for (const tope of [30000, 33000, 36000]) for (const costo of [20000, 22000, 24000, 26000]) for (const f of [(p) => p < tope ? 2500 : 0, (p) => p < tope ? 0 : 4000]) {
        M.fijo = f; const { d } = await ver('MLA5', 0.2, costo); assert.ok(d.margen > 0.2 - 1e-9, `${tope} ${costo} ${d.margen}`); assert.equal(d.fijo, f(d.precio));
    }
});
test('entiende números como se escriben acá', () => {
    for (const [t, n] of [['30', 30], ['12,5', 12.5], ['12.5', 12.5], ['$ 121.000', 121000], ['1.250.000,50', 1250000.5], ['', null], ['abc', null]]) assert.equal(numeroEscrito(t), n, t);
});
