const test = require('node:test'), assert = require('node:assert');
const { baseNueva, mlSimulado, llamar } = require('./simulado');
const db = require('../api/_lib/db'), cuentas = require('../api/_lib/cuentas'), ml = require('../api/_lib/ml');
const callback = require('../api/ml/callback'), resumen = require('../api/ml/resumen');
const tokens = (uid) => ({ user_id: uid, access_token: 'at-' + uid, refresh_token: uid + ':rt0', expires_in: 21600 });
const galleta = (r) => r.cookies.map(c => c.split(';')[0]).find(c => c.startsWith('ml_auth=') && c !== 'ml_auth=');
const entrar = (uid, previa = '') => llamar(callback, { url: `/api/ml/callback?code=${uid}&state=abc`, cookie: `ml_state=abc${previa ? '; ' + previa : ''}` });

test('los tokens quedan cifrados', async () => {
    const pg = await baseNueva(); mlSimulado();
    await cuentas.guardar(tokens(100), 'UNO');
    const f = (await pg.query('select * from ml_cuentas')).rows[0];
    assert.ok(!JSON.stringify(f).includes('rt0') && !JSON.stringify(f).includes('at-100'));
    assert.equal((await cuentas.sesionDe(100, ml.pedirToken)).at, 'at-100');
});
test('dos renovaciones a la vez usan un solo refresh token', async () => {
    await baseNueva(); const M = mlSimulado();
    await cuentas.guardar(tokens(100), 'UNO');
    await db.q(`update ml_cuentas set vence = now() - interval '1 hour'`);
    const r = await Promise.all([1, 2, 3, 4].map(() => cuentas.sesionDe(100, ml.pedirToken, 20)));
    assert.equal(M.renovaciones, 1);
    assert.ok(r.every(s => s.at === 'at-100'));
    await db.q(`update ml_cuentas set vence = now() - interval '1 hour'`);
    await cuentas.sesionDe(100, ml.pedirToken, 20); // el token nuevo quedó guardado y sirve
    assert.equal(M.renovaciones, 2);
});
test('una cuenta no habilitada no entra', async () => {
    const pg = await baseNueva(); mlSimulado();
    const r = await entrar(999);
    assert.equal(r.estado, 400); assert.match(r.cuerpo, /999/); assert.ok(!galleta(r));
    assert.equal((await pg.query('select * from ml_cuentas')).rows.length, 0);
});
test('sin sesión, o con la cookie alterada, no hay datos', async () => {
    await baseNueva(); mlSimulado();
    const c = galleta(await entrar(100));
    assert.equal((await llamar(resumen, { cookie: c })).estado, 200);
    assert.equal((await llamar(resumen)).estado, 401);
    assert.equal((await llamar(resumen, { cookie: c.slice(0, -3) + 'AAA' })).estado, 401);
    const vieja = 'ml_auth=' + Buffer.from(JSON.stringify({ at: 'x', rt: 'y', uid: 100 })).toString('base64url');
    assert.equal((await llamar(resumen, { cookie: vieja })).estado, 401);
});
test('conectar la segunda cuenta no reemplaza la primera en el navegador', async () => {
    const pg = await baseNueva(); mlSimulado();
    const c = galleta(await entrar(100));
    const r = await entrar(200, c);
    assert.equal(r.estado, 200); assert.ok(!galleta(r));
    assert.equal((await pg.query('select * from ml_cuentas')).rows.length, 2);
});
test('sin base de datos todo sigue como antes (cookie)', async () => {
    mlSimulado(); const url = process.env.DATABASE_URL; delete process.env.DATABASE_URL;
    try {
        const c = galleta(await entrar(999));
        const s = await ml.sesionValida({ headers: { cookie: c } }, {});
        assert.equal(s.at, 'at-999');
        assert.deepEqual(JSON.parse((await llamar(resumen)).cuerpo), { activa: false });
    } finally { process.env.DATABASE_URL = url; }
});
test('renovar rechaza a quien no tiene un permiso firmado para una cuenta habilitada', async () => {
    await baseNueva(); const M = mlSimulado(), renovar = require('../api/ml/renovar');
    const sesion = decodeURIComponent(galleta(await entrar(100)).slice('ml_auth='.length));
    await db.q("update ml_cuentas set vence = now() - interval '1 hour'");
    const pedir = (t, method = 'POST') => llamar(renovar, { method, authorization: t && 'Bearer ' + t });
    const hasta = Date.now() + 60000;
    const malos = [undefined, 'x.y', sesion, db.firmar({ renovar: '999', hasta }), db.firmar({ renovar: '100', hasta: Date.now() - 1 })];
    for (const t of malos) assert.equal((await pedir(t)).estado, 401);
    assert.equal((await pedir(db.firmar({ renovar: '100', hasta }), 'GET')).estado, 405);
    assert.equal(M.renovaciones, 0);
});
