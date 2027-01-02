// Entrar desde otro navegador con un código
const test = require('node:test'), assert = require('node:assert'), { Readable } = require('stream');
const { baseNueva, mlSimulado, llamar } = require('./simulado');
const db = require('../api/_lib/db'), cuentas = require('../api/_lib/cuentas'), accesos = require('../api/_lib/accesos');
const status = require('../api/ml/status'), resumen = require('../api/ml/resumen');
const duena = () => 'ml_auth=' + db.firmar({ uid: 100, hasta: Date.now() + 1e6 });
function post(datos, cookie = '', api = status) {
    const req = Readable.from([Buffer.from(JSON.stringify(datos))]);
    Object.assign(req, { method: 'POST', url: '/api/ml/status', headers: { cookie, host: 'x.test', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/140' } });
    return new Promise(ok => { const h = {}; const res = { statusCode: 200, setHeader: (k, v) => { h[k] = v; }, getHeader: (k) => h[k], end: (c) => ok({ estado: res.statusCode, d: JSON.parse(c), cookie: [].concat(h['Set-Cookie'] || []).map(x => x.split(';')[0])[0] }) }; api(req, res); });
}
async function preparar() { await baseNueva(); mlSimulado(); await cuentas.guardar({ user_id: 100, access_token: 'at-100', refresh_token: '100:rt0', expires_in: 21600 }, 'UNO'); }
const ve = async (cookie) => (await llamar(resumen, { cookie })).estado;

test('el código habilita otro navegador una sola vez, y se le puede quitar el acceso', async () => {
    await preparar();
    const c = await post({ accion: 'crear' }, duena()); assert.match(c.d.codigo, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    assert.ok(!JSON.stringify(await db.q('select * from codigos_acceso')).includes(c.d.codigo.replace('-', '')));
    const r = await post({ accion: 'canjear', codigo: ' ' + c.d.codigo.toLowerCase().replace('-', ' ') }); assert.equal(r.estado, 200);
    assert.equal(await ve(r.cookie), 200);
    const st = JSON.parse((await llamar(status, { cookie: r.cookie })).cuerpo); assert.deepEqual([st.conectado, st.userId, st.conCodigo], [true, 100, true]);
    assert.equal(JSON.parse((await llamar(status, { cookie: duena() })).cuerpo).conCodigo, false);
    assert.equal((await post({ accion: 'canjear', codigo: c.d.codigo })).estado, 400);          // ya usado
    for (const accion of ['crear', 'quitar']) assert.equal((await post({ accion }, r.cookie)).estado, 403); // no puede habilitar a otros
    assert.deepEqual((await post({ accion: 'crear' }, duena())).d.navegadores.map(x => x.nombre), ['Chrome en Windows']);
    assert.equal((await post({ accion: 'quitar' }, duena())).d.quitados, 1);
    assert.equal(await ve(r.cookie), 401); assert.equal(await ve(duena()), 200);
});
test('no sirve un código vencido, viejo, inventado o con demasiados intentos', async () => {
    await preparar();
    assert.equal((await post({ accion: 'crear' })).estado, 401);
    assert.equal((await post({ accion: 'canjear' })).estado, 400);
    const a = (await accesos.crear(100)).codigo, b = (await accesos.crear(100)).codigo;
    assert.equal(await accesos.canjear(a), null); // vale solo el último
    await db.q("update codigos_acceso set vence = now() - interval '1 minute'"); assert.equal(await accesos.canjear(b), null);
    const c = (await accesos.crear(100)).codigo;
    for (let i = 0; i < accesos.INTENTOS; i++) assert.equal(await accesos.canjear('AAAA-AAAA'), null);
    assert.equal(await accesos.canjear(c), null);
});
test('salir cierra ese acceso, y conectar con Mercado Libre lo vuelve principal', async () => {
    await preparar();
    const entrar = async () => (await post({ accion: 'canjear', codigo: (await accesos.crear(100)).codigo })).cookie;
    const a = await entrar(); await post({}, a, require('../api/ml/logout')); assert.equal(await ve(a), 401);
    const r = await llamar(require('../api/ml/callback'), { url: '/api/ml/callback?code=100&state=abc', cookie: 'ml_state=abc; ' + await entrar() });
    const nueva = r.cookies.map(c => c.split(';')[0]).find(c => c.startsWith('ml_auth=')); assert.ok(nueva);
    assert.equal((await post({ accion: 'crear' }, nueva)).estado, 200);
});
