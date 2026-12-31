// App completa en http://localhost:5179 con Mercado Libre simulado: node pruebas/servidor.js
const http = require('http'), fs = require('fs'), path = require('path');
const { baseNueva, mlSimulado, orden } = require('./simulado');
const cuentas = require('../api/_lib/cuentas'), db = require('../api/_lib/db');
const { correr } = require('../tareas/diario');
const raiz = path.join(__dirname, '..');
const tipos = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
(async () => {
    await baseNueva(); const M = mlSimulado();
    for (const [uid, nick] of [[100, 'CUENTA PRINCIPAL'], [200, 'CUENTA SECUNDARIA']]) await cuentas.guardar({ user_id: uid, access_token: 'at-' + uid, refresh_token: uid + ':rt0', expires_in: 21600 }, nick);
    for (let i = 1; i <= 300; i++) M.item(i % 4 ? 100 : 200, 'MLA' + i, { price: 100 + i, available_quantity: i % 7, pictures: Array(i % 9).fill(1), calidad: i % 11 ? [50 + i * 7 % 50, 'UP_HAS_SHORTS', ...(i % 2 ? ['UP_PICTURES_QUANTITY_MIN'] : []), ...(i % 3 ? ['UP_HAS_PROMOTIONS'] : []), ...(i % 5 ? [] : ['UP_TS_MAIN_QUANTITY', 'UP_BEST_FINANCING'])] : null, title: `Neumático de ejemplo 195/65 R15 91H modelo ${i}`, date_created: new Date(Date.now() - (i * 11 % 900) * 86400000).toISOString(), permalink: null, ...(i % 10 ? {} : { attributes: [{ id: 'SELLER_SKU', value_name: 'SKU-MLA1' }] }), ...(i % 3 ? {} : { promo: 90 }) });
    for (let i = 1; i <= 60; i++) { M.ordenes[100].push(orden(i, 'MLA1', i % 14, 2)); M.visitas['MLA' + i] = i; }
    for (let i = 401; i <= 412; i++) M.item(100, 'MLA' + i, { title: 'Kit 2 Amortiguadores Monroe ' + i, price: 200000 + i });
    M.item(100, 'MLA420', { title: 'Kit 2 Amortiguadores Peugeot 206', price: 1698785886 });
    M.item(100, 'MLA421', { title: 'Kit 2 Amortiguadores Fiat Uno', price: 9000 });
    M.item(100, 'MLA422', { title: 'Kit 2 Amortiguadores de camión', price: 2900000 });
    await correr();
    await db.q(`update corridas set estado = 'error', detalle = '{"error":"ejemplo de falla"}' where uid = 200`);
    http.createServer(async (req, res) => {
        const u = new URL(req.url, 'http://x'), api = u.pathname.match(/^\/api\/ml\/([\w-]+)$/);
        if (u.pathname === '/entrar') { res.setHeader('Set-Cookie', `ml_auth=${db.firmar({ uid: 100, hasta: Date.now() + 1e8 })}; Path=/api/ml; HttpOnly`); res.statusCode = 302; res.setHeader('Location', '/'); return res.end(); }
        if (api) { try { return await require('../api/ml/' + api[1])(req, res); } catch (e) { res.statusCode = 500; return res.end(e.message); } }
        const f = { '/': 'index.html', '/app.js': 'app.js', '/estilos.css': 'estilos.css', '/costos_ml.js': 'costos_ml.js', '/sinventas.js': 'sinventas.js', '/costos.js': 'costos.js', '/calidad.js': 'calidad.js' }[u.pathname];
        if (!f) { res.statusCode = 404; return res.end(); }
        res.setHeader('Content-Type', tipos[path.extname(f)] + '; charset=utf-8'); res.end(fs.readFileSync(path.join(raiz, f)));
    }).listen(5179, '127.0.0.1', () => console.log('http://localhost:5179'));
})();
