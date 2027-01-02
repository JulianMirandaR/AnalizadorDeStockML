// Mercado Libre simulado + base en memoria, para probar sin tocar cuentas reales.
const { PGlite } = require('@electric-sql/pglite');
const db = require('../api/_lib/db');

process.env.DATABASE_URL = 'prueba';
process.env.CLAVE_APP = 'clave-de-prueba-clave-de-prueba-1234';
process.env.ML_CLIENT_ID = 'id'; process.env.ML_CLIENT_SECRET = 'secreto';
process.env.ML_CUENTAS = '100,200';

async function baseNueva() {
    const pg = new PGlite();
    db.usarConexion(async (t, v) => (await pg.query(t, v)).rows);
    await db.asegurarEsquema();
    return pg;
}
const haceDias = (n) => new Date(Date.now() - n * 86400000).toISOString();

function mlSimulado() {
    const M = { rt: { 100: 'rt0', 200: 'rt0' }, renovaciones: 0, pedidos: [], fallas: {}, items: {}, ordenes: { 100: [], 200: [] }, visitas: {} };
    const resp = (status, data) => ({ ok: status < 400, status, json: async () => data });
    M.item = (uid, id, extra = {}) => {
        M.items[id] = { uid, id, title: 'Cubierta ' + id, price: 100, available_quantity: 5, status: 'active', listing_type_id: 'gold_special',
            pictures: [1, 2, 3, 4, 5], health: 0.9, tags: [], date_created: haceDias(400), category_id: 'MLA22195', shipping: { free_shipping: true }, envio: 10, permalink: 'https://x/' + id,
            attributes: [{ id: 'SELLER_SKU', value_name: 'SKU-' + id }], ...extra };
    };
    global.fetch = async (url, op = {}) => {
        const u = new URL(url), p = u.pathname, q = u.searchParams;
        if (u.host === 'pagina.test') {
            const r = await llamar(require('../api/ml/renovar'), { url: p, method: op.method, authorization: op.headers.Authorization });
            M.pagina = (M.pagina || []).concat(r);
            return resp(r.estado, JSON.parse(r.cuerpo));
        }
        if (p === '/oauth/token') {
            const b = new URLSearchParams(op.body);
            await new Promise(r => setTimeout(r, 30));
            if (b.get('grant_type') === 'authorization_code') {
                const uid = Number(b.get('code'));
                M.rt[uid] = 'rt-login';
                return resp(200, { access_token: 'at-' + uid, refresh_token: `${uid}:rt-login`, user_id: uid, expires_in: 21600 });
            }
            const [uid, rt] = b.get('refresh_token').split(':');
            if (M.rt[uid] !== rt) return resp(400, { message: 'invalid_grant' }); // de un solo uso
            M.rt[uid] = 'rt' + (++M.renovaciones);
            return resp(200, { access_token: 'at-' + uid, refresh_token: `${uid}:${M.rt[uid]}`, user_id: Number(uid), expires_in: 21600 });
        }
        // Solo se acepta cambiar el precio, y solo si la prueba lo habilita
        if (op.method === 'PUT' && M.permitirPrecios && /^\/items\/\w+$/.test(p)) {
            const i = M.items[p.split('/')[2]], b = JSON.parse(op.body); M.escrituras = (M.escrituras || []).concat({ p, b });
            if (i.automatico) return resp(400, { message: 'Validation error', cause: [{ message: 'Cannot modify price on items with dynamic pricing' }] });
            if (M.sinPermiso) return resp(403, { message: 'forbidden' });
            i.price = b.price || b.variations[0].price; return resp(200, i);
        }
        if (op.method === 'POST' && p === '/answers' && M.permitirRespuestas) {
            const b = JSON.parse(op.body), x = (M.preguntas || []).find(y => y.id === b.question_id); M.respuestas = (M.respuestas || []).concat(b);
            Object.assign(x, { status: 'ANSWERED', answer: { text: b.text } }); return resp(200, x);
        }
        if (op.method && op.method !== 'GET') throw new Error('ESCRITURA A ML: ' + p);
        M.pedidos.push(p);
        const uid = Number(String(op.headers.Authorization).split('at-')[1]);
        for (const k of Object.keys(M.fallas)) if (p.includes(k) && M.fallas[k].veces-- > 0) return resp(M.fallas[k].estado, {});
        let m;
        if (p === '/users/me') return resp(200, { id: uid, nickname: 'CUENTA' + uid });
        if (p === '/questions/search') {
            const l = (M.preguntas || []).filter(x => x.status === q.get('status') && (q.get('item') ? x.item_id === q.get('item') : String(x.seller_id) === q.get('seller_id'))).sort((a, b) => b.id - a.id);
            return resp(200, { total: l.length, questions: l });
        }
        if ((m = p.match(/^\/questions\/(\d+)$/))) { const x = (M.preguntas || []).find(y => String(y.id) === m[1]); return x ? resp(200, x) : resp(404, {}); }
        if ((m = p.match(/^\/items\/(\w+)\/description$/))) return resp(200, { plain_text: 'Descripción de ' + m[1] });
        if (p.endsWith('/items/search')) {
            const ids = Object.values(M.items).filter(i => i.uid === uid && i.status === 'active' && (q.get('catalog_listing') !== 'true' || i.cat)).map(i => i.id);
            const desde = Number(q.get('scroll_id') || 0);
            return resp(200, { results: ids.slice(desde, desde + 100), scroll_id: String(desde + 100) });
        }
        if ((m = p.match(/^\/items\/(\w+)\/sale_price$/))) { const i = M.items[m[1]]; return resp(200, i.promo ? { amount: i.promo, regular_amount: i.price } : { amount: i.price, regular_amount: null }); }
        if ((m = p.match(/^\/items\/(\w+)\/visits\/time_window$/))) return m[1] in M.visitas ? resp(200, { total_visits: M.visitas[m[1]] }) : resp(200, { total_visits: 0 });
        if ((m = p.match(/^\/user-products\/(\w+)\/stock$/))) return M.productos && M.productos[m[1]] ? resp(200, { id: m[1], locations: M.productos[m[1]] }) : resp(404, {});
        if ((m = p.match(/^\/items\/(\w+)$/))) return M.items[m[1]] ? resp(200, M.items[m[1]]) : resp(404, {});
        // Comisión 13%; Premium suma cuotas: 12,9%, o 8,5% con el plan de 3
        if (p === '/sites/MLA/listing_prices') {
            const c = q.get('listing_type_id') !== 'gold_pro' ? 0 : q.get('tags') === '3x_campaign' ? 8.5 : 12.9;
            return resp(200, { listing_type_id: q.get('listing_type_id'), sale_fee_details: { percentage_fee: 13 + c, financing_add_on_fee: c, fixed_fee: M.fijo ? M.fijo(Number(q.get('price'))) : 0 } });
        }
        if (p.endsWith('/shipping_options/free')) { const i = M.items[q.get('item_id')]; return i && i.envio != null ? resp(200, { coverage: { all_country: { list_cost: i.envio } } }) : resp(404, {}); }
        if ((m = p.match(/^\/item\/(\w+)\/performance$/))) {
            const i = M.items[m[1]]; if (!i || !i.calidad) return resp(404, {});
            return resp(200, { score: i.calidad[0], buckets: [{ key: 'X', variables: null }, { key: 'Y', variables: [{ rules: [{ key: 'LISTA', status: 'COMPLETED' }, ...i.calidad.slice(1).map(key => ({ key, status: 'PENDING' }))] }] }] });
        }
        if ((m = p.match(/^\/items\/(\w+)\/price_to_win$/))) { const c = (M.items[m[1]] || {}).cat; return resp(200, c ? { item_id: m[1], status: c[0], price_to_win: c[1], winner: { item_id: c[2], price: c[3] } } : { item_id: m[1], status: 'not_listed', price_to_win: null }); }
        if ((m = p.match(/^\/suggestions\/user\/(\d+)\/items$/))) return resp(200, { items: Object.values(M.items).filter(i => i.uid === Number(m[1]) && i.otras).map(i => i.id) });
        if ((m = p.match(/^\/suggestions\/items\/(\w+)\/details$/))) {
            const l = (M.items[m[1]] || {}).otras; if (!l) return resp(404, {});
            return resp(200, { item_id: m[1], metadata: { graph: l.map(([amount, title, sold_quantity]) => ({ price: { amount }, info: { title, sold_quantity } })) } });
        }
        if (p === '/advertising/advertisers') return M.ads && M.ads[uid] ? resp(200, { advertisers: [{ advertiser_id: uid, site_id: 'MLA' }] }) : resp(403, {});
        if ((m = p.match(/^\/advertising\/MLA\/advertisers\/(\d+)\/product_ads\/(campaigns|ads)\/search$/))) {
            if (op.headers['Api-Version'] !== '2') return resp(404, {});
            let l = M.ads[m[1]][m[2]]; const e = q.get('filters[statuses]'), o = Number(q.get('offset')), n = Number(q.get('limit'));
            if (e) l = l.filter(x => x.status === e);
            if (q.get('sort_by') === 'cost') l = [...l].sort((a, b) => b.metrics.cost - a.metrics.cost);
            return resp(200, { paging: { total: l.length }, results: l.slice(o, o + n) });
        }
        if (p === '/orders/search') {
            const a = new Date(q.get('order.date_created.from')), b = new Date(q.get('order.date_created.to')), o = Number(q.get('offset'));
            const l = M.ordenes[uid].filter(x => new Date(x.date_created) >= a && new Date(x.date_created) <= b);
            return resp(200, { results: l.slice(o, o + 50), paging: { total: l.length } });
        }
        return resp(404, {});
    };
    return M;
}
const orden = (id, mla, dias, unidades = 1, status = 'paid') => ({ id, date_created: haceDias(dias), status, buyer: { nickname: 'NO-GUARDAR' },
    order_items: [{ item: { id: mla, seller_sku: 'SKU-' + mla }, quantity: unidades, unit_price: 100, sale_fee: 13 }] });
// Petición y respuesta como las de Vercel
async function llamar(fn, { url = '/', cookie = '', method = 'GET', authorization } = {}) {
    const h = {}, res = { statusCode: 200, setHeader: (k, v) => { h[k] = v; }, getHeader: (k) => h[k], end: (b) => { res.cuerpo = b; } };
    await fn({ url, method, headers: { cookie, authorization, host: 'app.test', 'x-forwarded-proto': 'https' } }, res);
    return { estado: res.statusCode, cuerpo: res.cuerpo, cookies: [].concat(h['Set-Cookie'] || []) };
}
module.exports = { baseNueva, mlSimulado, orden, haceDias, llamar };
