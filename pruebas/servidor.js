// App completa en http://localhost:5179 con Mercado Libre simulado: node pruebas/servidor.js
const http = require('http'), fs = require('fs'), path = require('path');
const { baseNueva, mlSimulado, orden } = require('./simulado');
const cuentas = require('../api/_lib/cuentas'), db = require('../api/_lib/db');
const costos = require('../api/_lib/costos');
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
    for (let i = 1; i <= 150; i++) { const x = M.items['MLA' + i], t = 'Neumático Marca 205/55 R16 M' + i; x.title = t; x.catalog_product_id = 'MLA9' + i;
        if (i % 5) x.otras = Array.from({ length: i % 6 + 1 }, (_, k) => [Math.round(x.price * (0.85 + (i % 4) * 0.06 + k * 0.07)), t + ' oferta ' + k, k * 7]);
        if (i % 3) x.cat = i % 6 === 1 ? ['winning', x.price, x.id, x.price] : ['competing', Math.round(x.price * (0.7 + (i % 5) * 0.06)), 'MLA77' + i, Math.round(x.price * 0.95)]; }
    const camp = (id, name, acos_target, status = 'active') => ({ id, name, status, acos_target, daily_budget: 10000, metrics: { cost: 4000, total_amount: 60000, units_quantity: 90 } });
    M.ads = { 100: { campaigns: [camp(1, 'Potenciar cubiertas', 3), camp(2, 'Mucho margen', 6), camp(3, 'Navidad', 10, 'paused')],
        ads: Array.from({ length: 150 }, (_, k) => k + 1).filter(i => i % 4).map(i => ({ item_id: 'MLA' + i, campaign_id: i % 13 ? 1 + i % 2 : 3, status: i % 17 ? 'active' : 'hold', title: 'Neumatico ' + i, price: 100 + i, brand_value_name: 'Marca',
            metrics: { cost: i * 1.7, clicks: i * 3, prints: i * 90, total_amount: i % 9 ? (100 + i) * (i % 6) : 0, units_quantity: i % 9 ? i % 6 : 0, organic_units_quantity: i % 3 } })) } };
    await costos.preparar();
    await costos.guardarLista('stock', 'ejemplo.xlsx', Array.from({ length: 280 }, (_, k) => [`SKU-MLA${k + 1}`, (100 + k) * (0.3 + (k % 8) * 0.04), '', 'Ejemplo']), true);
    // Herramientas de Etman con catálogo, y una que Mercado Libre no compara con nada
    ['Juego Bocallaves 23 Piezas Ejemplo', 'Caja De Herramientas Ejemplo', 'Caballetes Ejemplo Set X 2', 'Disco De Freno Ejemplo'].forEach((t, k) => {
        const id = 'MLA' + (430 + k), precio = 80000 + k * 9000;
        M.item(100, id, { title: t, price: precio, available_quantity: 5, category_id: 'MLA999', attributes: [{ id: 'SELLER_SKU', value_name: '9-HER' + k }], ...(k < 3 ? { catalog_product_id: 'MLA99' + k, cat: ['competing', precio * 0.9, 'MLA88' + k, precio * 0.92], otras: [[precio * 0.92, t, 4], [precio * 1.1, t, 1]] } : {}) });
    });
    await costos.guardarLista('etman', 'ejemplo.xlsx', [0, 1, 2, 3].map(k => ['HER' + k, 30000 + k * 6000, 'EJEMPLO', 'HERRAMIENTA']), true);
    await costos.guardarReglas('etman', { factores: [1], extra: 1, marcas: [] });
    // Preguntas: dos pendientes y otra que entra a los 45 segundos. Claude también es simulado.
    const preg = (id, mla, text, min) => ({ id, seller_id: 100, item_id: mla, text, status: 'UNANSWERED', date_created: new Date(Date.now() - min * 60000).toISOString() });
    M.preguntas = [preg(1, 'MLA1', 'Hola, ¿tenés 4 iguales? ¿De qué año son?', 190), preg(2, 'MLA430', 'Buenas, ¿el encastre es de media pulgada?', 12)]; M.permitirRespuestas = true;
    setTimeout(() => M.preguntas.push(preg(3, 'MLA2', '¿Hacen envíos a Santa Rosa?', 0)), 45000);
    process.env.ANTHROPIC_API_KEY = 'prueba';
    require('../api/_lib/preguntas').usarCliente({ beta: { messages: { create: async (p) => { await new Promise(r => setTimeout(r, 1500)); const dot = /4 iguales/.test(JSON.parse(p.messages[0].content).pregunta_del_comprador);
        return { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'u', name: 'proponer_respuesta', input: dot ? { respuesta: '¡Hola! Sí, tenemos stock para las 4 unidades. El DOT es [COMPLETAR DOT] y van las 4 iguales. Podés comprarlas directamente desde la publicación. ¡Saludos!', seguridad: 'a_revisar', motivo: 'La publicación tiene stock, pero no dice la fecha de fabricación.', falta: 'Mirá el DOT en el costado de las cubiertas y fijate si hay 4 iguales.', fuentes: [] }
            : { respuesta: '¡Hola! El encastre es de 1/2 pulgada, como figura en la ficha del fabricante. Tenemos stock disponible. ¡Saludos!', seguridad: 'confirmado', motivo: 'Figura en la ficha oficial del producto.', falta: '', fuentes: ['https://www.ejemplo.com/ficha'] } }] }; } } } });
    await correr(); M.permitirPrecios = true;
    await db.q(`update corridas set estado = 'error', detalle = '{"error":"ejemplo de falla"}' where uid = 200`);
    http.createServer(async (req, res) => {
        const u = new URL(req.url, 'http://x'), api = u.pathname.match(/^\/api\/ml\/([\w-]+)$/);
        if (u.pathname === '/entrar') { res.setHeader('Set-Cookie', `ml_auth=${db.firmar({ uid: 100, hasta: Date.now() + 1e8 })}; Path=/api/ml; HttpOnly`); res.statusCode = 302; res.setHeader('Location', '/'); return res.end(); }
        if (api) { try { return await require('../api/ml/' + api[1])(req, res); } catch (e) { res.statusCode = 500; return res.end(e.message); } }
        const f = { '/': 'index.html', '/app.js': 'app.js', '/estilos.css': 'estilos.css', '/costos_ml.js': 'costos_ml.js', '/sinventas.js': 'sinventas.js', '/costos.js': 'costos.js', '/calidad.js': 'calidad.js', '/cuenta.js': 'cuenta.js', '/preguntas.js': 'preguntas.js', '/publicidad.js': 'publicidad.js', '/precios_hoy.js': 'precios_hoy.js', '/corregir_precio.js': 'corregir_precio.js' }[u.pathname];
        if (!f) { res.statusCode = 404; return res.end(); }
        res.setHeader('Content-Type', tipos[path.extname(f)] + '; charset=utf-8'); res.end(fs.readFileSync(path.join(raiz, f)));
    }).listen(5179, '127.0.0.1', () => console.log('http://localhost:5179'));
})();
