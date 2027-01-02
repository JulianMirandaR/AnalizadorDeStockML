// Corregir el precio de UNA publicación según el margen elegido. Solo se aplica cuando la persona lo confirma.
// Margen = cuánto más se recibe que lo que costó: recibimos = costo × (1 + margen).
const ml = require('./ml');
const db = require('./db');
const cuentas = require('./cuentas');
const costos = require('./costos');

const MARGEN_MAX = 3;
// Desde este precio se supone que ML obliga a ofrecer envío gratis, aunque hoy la publicación no lo tenga
const ENVIO_GRATIS_DESDE = 33000;
const aviso = (m, estado = 400) => Object.assign(new Error(m), { validacion: true, estado });
const precioPara = (costo, margen, parte, fijo) => Math.ceil((costo * (1 + margen) + fijo) / (1 - parte));

// Lo que hay ahora en Mercado Libre, no lo que se guardó a la mañana
async function leer(mla, uid) {
    if (!/^MLA\d{1,15}$/.test(String(mla))) throw aviso('La publicación no es válida');
    const [fila] = await db.q('select uid::text as uid, sku, titulo from publicaciones where mla = $1', [mla]);
    if (!fila || !cuentas.permitida(fila.uid)) throw aviso('Esa publicación no es de una cuenta conectada', 404);
    if (fila.uid !== String(uid)) throw aviso('Esa publicación es de la otra cuenta. Elegila en el menú para cambiarle el precio', 409);
    const s = await cuentas.sesionDe(fila.uid, ml.pedirToken);
    if (!s) throw aviso('Esa cuenta no está conectada', 401);
    const [r, v] = await Promise.all([ml.mlGet(`/items/${mla}`, s.at), ml.mlGet(`/items/${mla}/sale_price?context=channel_marketplace`, s.at)]);
    if (!r.ok || !r.data || !r.data.id) throw aviso('Mercado Libre no respondió. Probá de nuevo en un rato', 502);
    if (!v.ok || !v.data || !(v.data.amount > 0)) throw aviso('No se pudo ver si la publicación tiene una promoción. Probá de nuevo en un rato', 502);
    const it = r.data;
    return { fila, token: s.at, it, actual: v.data.amount, promo: v.data.regular_amount > v.data.amount };
}

async function cobros(x, precio) {
    const { it, token, fila } = x, sh = it.shipping || {}, plan = (it.tags || []).filter(t => /^\d+x_campaign$/.test(t)).sort()[0];
    const conEnvio = sh.free_shipping || (sh.mode === 'me2' && precio >= ENVIO_GRATIS_DESDE);
    const [c, e] = await Promise.all([
        ml.mlGet('/sites/MLA/listing_prices?' + new URLSearchParams({ price: String(precio), category_id: it.category_id, listing_type_id: it.listing_type_id, currency_id: 'ARS', ...(plan ? { tags: plan } : {}) }), token),
        conEnvio ? ml.mlGet(`/users/${fila.uid}/shipping_options/free?` + new URLSearchParams({ item_id: it.id, item_price: String(precio) }), token) : null
    ]);
    const d = Array.isArray(c.data) ? c.data.find(y => y.listing_type_id === it.listing_type_id) : c.data, det = d && d.sale_fee_details;
    if (!c.ok || !det || det.percentage_fee == null) throw aviso('No se pudo consultar la comisión de Mercado Libre. Probá de nuevo en un rato', 502);
    const t = e && e.ok && e.data && e.data.coverage && e.data.coverage.all_country;
    if (e && (!t || t.list_cost == null)) throw aviso('No se pudo consultar el costo del envío. Probá de nuevo en un rato', 502);
    return { comision: det.percentage_fee / 100, fijo: det.fixed_fee || 0, envio: t ? t.list_cost : 0 };
}

// costoManual: el que escribió la persona, con IVA y por todo lo que incluye la publicación
async function calcular(mla, margen, costoManual, uid) {
    if (!(typeof margen === 'number' && margen >= 0 && margen <= MARGEN_MAX)) throw aviso(`El margen tiene que estar entre 0 y ${MARGEN_MAX * 100}%`);
    if (costoManual != null && !(typeof costoManual === 'number' && costoManual > 0 && costoManual < 1e9)) throw aviso('El costo tiene que ser un número mayor que cero');
    const [x, c] = await Promise.all([leer(mla, uid), costos.costoDePublicacion(mla)]);
    const costo = costoManual || c.costo;
    const base = { mla, titulo: x.fila.titulo, sku: x.fila.sku, actual: x.actual, promo: x.promo, costo: costo || null, cant: c.cant || 1, duda: !costoManual && c.duda || '', otro: !costoManual && !!c.otro, detalle: c.detalle || '', manual: !!costoManual };
    if (!costo) return { ...base, falta: true, x };
    const impuestos = c.cargos.impuestos + c.cargos.cupones;
    // La comisión fija y el envío dependen del precio: se recalcula hasta que no cambie.
    // Si queda saltando entre dos tramos, vale el precio más alto: así nunca se gana menos de lo elegido.
    const cuenta = async (p) => { const k = await cobros(x, p); return { k, p: precioPara(costo, margen, k.comision + impuestos, k.fijo + k.envio) }; };
    let precio = precioPara(costo, margen, 0.2, 0), k;
    for (let i = 0, tope = 0; i < 6; i++) {
        const r = await cuenta(precio); k = r.k;
        if (r.p === precio || (i > 2 && r.p < precio)) break;
        tope = Math.max(tope, r.p); precio = i > 1 ? tope : r.p;
        if (i === 5) k = (await cuenta(precio)).k;
    }
    const comision = Math.round(precio * k.comision), imp = Math.round(precio * impuestos), recibimos = precio - comision - imp - k.fijo - k.envio;
    return { ...base, precio, comision, impuestos: imp, fijo: k.fijo, envio: k.envio, recibimos: Math.round(recibimos), ganancia: Math.round(recibimos - costo), margen: recibimos / costo - 1, x };
}

const motivoMl = (r) => {
    const d = r.data || {}, t = [d.message, d.error, ...[].concat(d.cause || []).map(c => c && (c.message || c.code))].filter(Boolean).join(' ');
    if (r.status === 401 || r.status === 403) return 'Mercado Libre no le dio permiso a la app para cambiar precios';
    if (/automat|dynamic pricing|not_modifiable/i.test(t)) return 'Esta publicación tiene el precio automático activado. Desactivalo en Mercado Libre y volvé a probar';
    return `Mercado Libre no aceptó el cambio${t ? ': ' + t.slice(0, 200) : ''}`;
};

// visto: el precio de hoy y el nuevo que la persona tenía en pantalla al confirmar. Si algo cambió, no se toca nada.
async function aplicar({ mla, margen, costo, visto }, uid) {
    const c = await calcular(mla, margen, costo == null ? null : costo, uid), { x } = c;
    if (c.falta) throw aviso('Falta el costo de este producto');
    if (x.it.status !== 'active') throw aviso('La publicación ya no está activa', 409);
    if (c.promo) throw aviso('Tiene una promoción activa. Sacala en Mercado Libre y después corregí el precio', 409);
    if (!visto || visto.actual !== c.actual || visto.precio !== c.precio) throw aviso('El precio o los cargos cambiaron recién. Revisá la cuenta de nuevo antes de aplicar', 409);
    // Con variantes hay que mandarlas todas: ML borra las que no van en el pedido
    const vs = x.it.variations || [], cuerpo = vs.length ? { variations: vs.map(v => ({ id: v.id, price: c.precio })) } : { price: c.precio };
    const r = await fetch(`${ml.API}/items/${mla}`, { method: 'PUT', headers: { Authorization: `Bearer ${x.token}`, 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify(cuerpo) })
        .then(async y => ({ ok: y.ok, status: y.status, data: await y.json().catch(() => null) }));
    if (!r.ok) throw aviso(motivoMl(r), 409);
    const ahora = await ml.mlGet(`/items/${mla}?attributes=id,price`, x.token), quedo = ahora.ok && ahora.data ? ahora.data.price : null;
    if (quedo !== c.precio) throw aviso('Mercado Libre recibió el cambio, pero todavía no muestra el precio nuevo. Fijate en la publicación antes de volver a aplicar', 409);
    // El precio ya cambió: si falla el registro no hay que decir que falló el cambio
    try {
        await db.q(`insert into cambios (uid, mla, campo, antes, despues) values ($1, $2, 'precio', $3, $4)`, [x.fila.uid, mla, String(c.actual), String(c.precio)]);
        await db.q('update publicaciones set precio = $2, precio_lista = null where mla = $1', [mla, c.precio]);
        await db.q(`update resumenes set datos = jsonb_set(datos, '{preciosRaros}', coalesce((select jsonb_agg(p) from jsonb_array_elements(datos->'preciosRaros') p where p->>'mla' <> $2), '[]'::jsonb))
            where uid = $1 and dia = (select max(dia) from resumenes where uid = $1) and jsonb_typeof(datos->'preciosRaros') = 'array'`, [x.fila.uid, mla]);
    } catch (e) { console.error('precio, registro:', e.message); }
    return { aplicado: true, mla, antes: c.actual, precio: c.precio, ganancia: c.ganancia };
}
const publico = ({ x, ...c }) => c;

module.exports = { calcular: async (...a) => publico(await calcular(...a)), aplicar };
