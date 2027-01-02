// Tarea diaria: lee de Mercado Libre las publicaciones, ventas y visitas de cada cuenta y las guarda
// en la base. SOLO LEE: no modifica nada en Mercado Libre. La corre GitHub (.github/workflows/diario.yml).
// Los mensajes no incluyen precios, títulos ni ventas, porque quedan en el registro de GitHub.
const db = require('../api/_lib/db');
const cuentas = require('../api/_lib/cuentas');
const ml = require('../api/_lib/ml');
const { preciosRaros, descartarConCosto } = require('../api/_lib/precios');
const costos = require('../api/_lib/costos');
const { pendientes } = require('../api/_lib/calidad');
const publicidad = require('../api/_lib/publicidad');
const competencia = require('../api/_lib/competencia');

const DIA = 86400000;
const CFG = {
    paralelo: 10,
    diasPrimeraVez: 180,     // historia de ventas que se trae en la primera corrida
    diasRepaso: 15,          // después se releen los últimos días (cancelaciones, devoluciones)
    diasSinVentas: 90,
    visitasPorCorrida: 4000, // las visitas se piden de a una: se van rotando
    enviosPorCorrida: 2500,  // las que no tienen envío medido van todas; el resto se va rotando
    calidadPorCorrida: 2500, // igual que los envíos
    pocasFotos: 4,
    esperaBase: 1000
};
const ATRIBUTOS = 'id,title,price,original_price,available_quantity,status,listing_type_id,catalog_product_id,pictures,video_id,health,tags,date_created,permalink,seller_custom_field,attributes,variations,category_id,shipping,user_product_id';
const espera = (ms) => new Promise(r => setTimeout(r, ms));
const lotes = (a, n) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

// Pide a ML con reintentos ante límites (429) y caídas. El token se vuelve a leer porque dura 6 horas.
function clienteML(uid) {
    return async (ruta, extra) => {
        let r;
        for (let i = 0; i < 5; i++) {
            try {
                const s = await sesion(uid);
                r = await ml.mlGet(ruta, s.at, extra);
            } catch (e) {
                if (e.fatal) throw e;
                r = { ok: false, status: 0, data: null };
            }
            if (r.ok || (r.status !== 429 && r.status !== 0 && r.status < 500)) return r;
            await espera(CFG.esperaBase * 2 ** i);
        }
        return r;
    };
}
const enMemoria = new Map();
function sesion(uid) {
    const m = enMemoria.get(uid);
    if (m && m.hasta > Date.now()) return m.p;
    // En GitHub (PAGINA definida) la conexión la renueva la página, que es la que tiene la clave secreta de ML
    const pagina = process.env.PAGINA;
    const p = (pagina ? cuentas.sesionPorPagina(uid, pagina, CFG.esperaBase * 3) : cuentas.sesionDe(uid, ml.pedirToken)).then(s => {
        if (!s) throw Object.assign(new Error('La cuenta no está conectada: entrá a la app y tocá "Conectar Mercado Libre"'), { fatal: true });
        return s;
    }).catch(e => { enMemoria.delete(uid); throw Object.assign(e, { fatal: true }); });
    enMemoria.set(uid, { p, hasta: Date.now() + 60000 });
    return p;
}
const exigir = (r, que) => { if (!r.ok) throw new Error(`Mercado Libre respondió ${r.status} al leer ${que}`); return r.data; };

const skuDe = (x) => {
    const a = (x.attributes || []).find(t => t.id === 'SELLER_SKU');
    return (a && a.value_name) || x.seller_custom_field || null;
};

// filtro: para pedir solo algunas (las de catálogo, por ejemplo)
async function listarActivas(pedir, uid, filtro = '') {
    const ids = new Set();
    let scroll = '';
    for (;;) {
        const d = exigir(await pedir(`/users/${uid}/items/search?search_type=scan&status=active${filtro}&limit=100${scroll ? `&scroll_id=${encodeURIComponent(scroll)}` : ''}`), 'el listado de publicaciones');
        if (!d.results || !d.results.length) return [...ids];
        d.results.forEach(x => ids.add(x));
        scroll = d.scroll_id;
        if (!scroll) return [...ids];
    }
}

// Stock que no está en Full. ML informa el total en la publicación; el detalle por depósito es del producto,
// que comparten varias publicaciones: se pide una sola vez (productos guarda lo ya pedido).
async function stockPropio(pedir, it, productos) {
    if (!it.shipping || it.shipping.logistic_type !== 'fulfillment') return it.available_quantity ?? null;
    const ids = [...new Set(it.user_product_id ? [it.user_product_id] : (it.variations || []).map(v => v.user_product_id))];
    if (!ids.length || ids.some(x => !x)) return null;
    const partes = await Promise.all(ids.map(id => {
        if (!productos.has(id)) productos.set(id, pedir(`/user-products/${id}/stock`).then(r => r.ok && r.data && Array.isArray(r.data.locations)
            ? r.data.locations.filter(l => l.type !== 'meli_facility').reduce((s, l) => s + (l.quantity || 0), 0) : null));
        return productos.get(id);
    }));
    return partes.includes(null) ? null : partes.reduce((a, b) => a + b, 0);
}

async function leerPublicaciones(pedir, ids) {
    const filas = [], productos = new Map();
    await ml.mapLimit(ids, CFG.paralelo, async (id) => {
        const r = await pedir(`/items/${id}?attributes=${ATRIBUTOS}`);
        if (!r.ok || !r.data || !r.data.id) return;
        const it = r.data;
        // Precio que ve el comprador, con la promoción aplicada
        const p = await pedir(`/items/${id}/sale_price?context=channel_marketplace`);
        const venta = p.ok && p.data && p.data.amount ? p.data : null;
        filas.push({
            mla: it.id, sku: skuDe(it) || (it.variations || []).map(skuDe).find(Boolean) || null, titulo: it.title,
            precio: venta ? venta.amount : it.price, precio_lista: (venta ? venta.regular_amount : it.original_price) || null,
            stock: it.available_quantity ?? null, propio: await stockPropio(pedir, it, productos), estado: it.status, tipo: it.listing_type_id, catalogo: it.catalog_product_id || null,
            fotos: (it.pictures || []).length, tiene_video: !!it.video_id, salud: it.health ?? null,
            etiquetas: it.tags || [], creada: it.date_created || null, link: it.permalink || null,
            categoria: it.category_id || null, envio_gratis: !!(it.shipping && it.shipping.free_shipping)
        });
    });
    return filas;
}

async function guardarPublicaciones(uid, filas) {
    for (const lote of lotes(filas, 300)) {
        const datos = JSON.stringify(lote);
        // Primero se anotan los cambios contra lo guardado, después se actualiza
        await db.q(`insert into cambios (uid, mla, campo, antes, despues)
            select $1, n.mla, c.campo, c.antes, c.despues
            from jsonb_to_recordset($2::jsonb) as n(mla text, precio numeric, stock int, estado text)
            join publicaciones p on p.mla = n.mla
            cross join lateral (values ('precio', trim_scale(p.precio)::text, trim_scale(n.precio)::text),
                ('stock', p.stock::text, n.stock::text), ('estado', p.estado, n.estado)) as c(campo, antes, despues)
            where c.antes is distinct from c.despues`, [uid, datos]);
        await db.q(`insert into publicaciones (mla, uid, sku, titulo, precio, precio_lista, stock, propio, estado, tipo, catalogo, fotos,
                tiene_video, salud, etiquetas, creada, link, categoria, envio_gratis, actualizada)
            select mla, $1, sku, titulo, precio, precio_lista, stock, propio, estado, tipo, catalogo, fotos, tiene_video, salud,
                array(select jsonb_array_elements_text(etiquetas)), creada, link, categoria, envio_gratis, now()
            from jsonb_to_recordset($2::jsonb) as n(mla text, sku text, titulo text, precio numeric, precio_lista numeric, stock int, propio int,
                estado text, tipo text, catalogo text, fotos int, tiene_video boolean, salud numeric, etiquetas jsonb, creada timestamptz, link text, categoria text, envio_gratis boolean)
            on conflict (mla) do update set uid = excluded.uid, sku = excluded.sku, titulo = excluded.titulo, precio = excluded.precio,
                precio_lista = excluded.precio_lista, stock = excluded.stock, propio = excluded.propio, estado = excluded.estado, tipo = excluded.tipo,
                catalogo = excluded.catalogo, fotos = excluded.fotos, tiene_video = excluded.tiene_video, salud = excluded.salud,
                etiquetas = excluded.etiquetas, creada = excluded.creada, link = excluded.link, categoria = excluded.categoria, envio_gratis = excluded.envio_gratis, actualizada = excluded.actualizada`, [uid, datos]);
    }
}

// Las que estaban activas y ya no figuran en el listado (pausadas, finalizadas o eliminadas)
const marcarInactivas = (uid, ids) => db.q(`with fuera as (
        update publicaciones set estado = 'inactiva', actualizada = now()
        where uid = $1 and estado = 'active' and not (mla = any($2::text[])) returning mla)
    insert into cambios (uid, mla, campo, antes, despues) select $1, mla, 'estado', 'active', 'inactiva' from fuera`, [uid, ids]);

async function leerVentas(pedir, uid, ahora) {
    const previa = (await db.q(`select max(fin) as f from corridas where uid = $1 and estado in ('completa', 'parcial')`, [uid]))[0].f;
    const dias = previa ? Math.ceil((ahora - new Date(previa).getTime()) / DIA) + CFG.diasRepaso : CFG.diasPrimeraVez;
    let total = 0;
    // De a pocos días, para no pasar el tope de páginas de ML
    for (let hasta = ahora, fin = ahora - dias * DIA; hasta > fin; hasta -= 5 * DIA) {
        const desde = Math.max(hasta - 5 * DIA, fin);
        for (let offset = 0; ; offset += 50) {
            const d = exigir(await pedir(`/orders/search?` + new URLSearchParams({
                seller: String(uid), 'order.date_created.from': new Date(desde).toISOString(), 'order.date_created.to': new Date(hasta).toISOString(),
                sort: 'date_asc', limit: '50', offset: String(offset)
            })), 'las ventas');
            const filas = new Map();
            (d.results || []).forEach(o => (o.order_items || []).forEach(x => {
                if (!x.item || !x.item.id) return;
                const variante = x.item.variation_id || 0, k = `${o.id}|${x.item.id}|${variante}`, f = filas.get(k);
                if (f) { f.unidades += x.quantity || 0; return; }
                filas.set(k, { orden: o.id, mla: x.item.id, variante, fecha: o.date_created, estado: o.status,
                    sku: x.item.seller_sku || x.item.seller_custom_field || null, unidades: x.quantity || 0, precio: x.unit_price ?? null, comision: x.sale_fee ?? null });
            }));
            if (filas.size) {
                await db.q(`insert into ventas (orden, mla, variante, uid, fecha, estado, sku, unidades, precio, comision)
                    select orden, mla, variante, $1, fecha, estado, sku, unidades, precio, comision
                    from jsonb_to_recordset($2::jsonb) as n(orden bigint, mla text, variante bigint, fecha timestamptz, estado text, sku text, unidades int, precio numeric, comision numeric)
                    on conflict (orden, mla, variante) do update set estado = excluded.estado, unidades = excluded.unidades`, [uid, JSON.stringify([...filas.values()])]);
                total += filas.size;
            }
            if (offset + 50 >= ((d.paging && d.paging.total) || 0) || !(d.results || []).length) break;
        }
    }
    return total;
}

// Visitas de las que no venden: separan "nadie la ve" de "la ven pero no compran"
async function leerVisitas(pedir, uid) {
    const pend = await db.q(`select mla from publicaciones p where uid = $1 and estado = 'active' and stock > 0
            and (visitas_fecha is null or visitas_fecha < now() - interval '6 days')
            and not exists (select 1 from ventas v where v.mla = p.mla and v.estado <> 'cancelled' and v.fecha > now() - make_interval(days => $2))
        order by visitas_fecha nulls first, creada, mla limit $3`, [uid, CFG.diasSinVentas, CFG.visitasPorCorrida]);
    let leidas = 0;
    for (const lote of lotes(pend, 200)) {
        const filas = [];
        await ml.mapLimit(lote, CFG.paralelo, async ({ mla }) => {
            const r = await pedir(`/items/${mla}/visits/time_window?last=30&unit=day`);
            if (r.ok && r.data && r.data.total_visits != null) filas.push({ mla, v: r.data.total_visits });
        });
        if (filas.length) await db.q(`update publicaciones p set visitas30 = n.v, visitas_fecha = now()
            from jsonb_to_recordset($1::jsonb) as n(mla text, v int) where p.mla = n.mla`, [JSON.stringify(filas)]);
        leidas += filas.length;
        if (!filas.length) break; // ML no las está dando: no insistir con miles de pedidos
    }
    return { pedidas: pend.length, leidas };
}

// Comisión y costo de las cuotas. Dependen de la categoría, el tipo de publicación y el plan de cuotas, así que
// se pregunta una vez por combinación. El cargo fijo cambia según el precio: por eso los precios bajos van por tramo.
async function leerComisiones(pedir, uid) {
    const combos = await db.q(`select categoria, tipo, coalesce((select min(e) from unnest(etiquetas) e where e ~ '^[0-9]+x_campaign$'), '') as plan,
            least(floor(precio / 5000), 12)::int as tramo, max(precio)::float as precio, array_agg(mla) as mlas
        from publicaciones where uid = $1 and estado = 'active' and categoria is not null and precio > 0 group by 1, 2, 3, 4`, [uid]);
    const filas = [];
    await ml.mapLimit(combos, CFG.paralelo, async (c) => {
        const r = await pedir('/sites/MLA/listing_prices?' + new URLSearchParams({ price: String(c.precio), category_id: c.categoria, listing_type_id: c.tipo, currency_id: 'ARS', ...(c.plan ? { tags: c.plan } : {}) }));
        const d = Array.isArray(r.data) ? r.data.find(x => x.listing_type_id === c.tipo) : r.data, det = d && d.sale_fee_details;
        if (!r.ok || !det || det.percentage_fee == null) return;
        const cuotas = det.financing_add_on_fee || 0;
        c.mlas.forEach(mla => filas.push({ mla, comision: (det.percentage_fee - cuotas) / 100, cuotas: cuotas / 100, fijo: det.fixed_fee || 0 }));
    });
    for (const lote of lotes(filas, 2000)) await db.q(`update publicaciones p set comision = round(n.comision, 5), cuotas = round(n.cuotas, 5), cargo_fijo = n.fijo
        from jsonb_to_recordset($1::jsonb) as n(mla text, comision numeric, cuotas numeric, fijo numeric) where p.mla = n.mla`, [JSON.stringify(lote)]);
    return filas.length;
}

// Envío gratis que paga el vendedor por una unidad
async function leerEnvios(pedir, uid) {
    await db.q(`update publicaciones set envio = 0, envio_fecha = now() where uid = $1 and estado = 'active' and envio_gratis = false`, [uid]);
    const pend = await db.q(`select mla from publicaciones where uid = $1 and estado = 'active' and envio_gratis and envio_fecha is null
        union all (select mla from publicaciones where uid = $1 and estado = 'active' and envio_gratis and envio_fecha < now() - interval '20 hours' order by envio_fecha, mla limit $2)`, [uid, CFG.enviosPorCorrida]);
    let leidos = 0;
    for (const lote of lotes(pend, 200)) {
        const filas = [];
        await ml.mapLimit(lote, CFG.paralelo, async ({ mla }) => {
            const r = await pedir(`/users/${uid}/shipping_options/free?item_id=${mla}`), c = r.ok && r.data && r.data.coverage && r.data.coverage.all_country;
            if (c && c.list_cost != null) filas.push({ mla, v: c.list_cost });
        });
        if (filas.length) await db.q(`update publicaciones p set envio = n.v, envio_fecha = now()
            from jsonb_to_recordset($1::jsonb) as n(mla text, v numeric) where p.mla = n.mla`, [JSON.stringify(filas)]);
        leidos += filas.length;
        if (!filas.length) break;
    }
    return { pedidos: pend.length, leidos };
}

// Puntaje de calidad de ML y qué falta mejorar. 404 = ML todavía no lo calculó.
async function leerCalidad(pedir, uid) {
    const pend = await db.q(`select mla from publicaciones where uid = $1 and estado = 'active' and calidad_fecha is null
        union all (select mla from publicaciones where uid = $1 and estado = 'active' and calidad_fecha < now() - interval '20 hours' order by calidad_fecha, mla limit $2)`, [uid, CFG.calidadPorCorrida]);
    let leidas = 0;
    for (const lote of lotes(pend, 200)) {
        const filas = [];
        await ml.mapLimit(lote, CFG.paralelo, async ({ mla }) => {
            const r = await pedir(`/item/${mla}/performance`);
            if (r.ok && r.data && r.data.score != null) filas.push({ mla, c: Math.round(r.data.score), m: pendientes(r.data) });
            else if (r.status === 404) filas.push({ mla, c: null, m: [] });
        });
        if (filas.length) await db.q(`update publicaciones p set calidad = coalesce(n.c, p.calidad), mejoras = case when n.c is null then p.mejoras else array(select jsonb_array_elements_text(n.m)) end, calidad_fecha = now()
            from jsonb_to_recordset($1::jsonb) as n(mla text, c int, m jsonb) where p.mla = n.mla`, [JSON.stringify(filas)]);
        leidas += filas.length;
        if (!filas.length) break;
    }
    return { pedidas: pend.length, leidas };
}

// Publicaciones de Etman de las que ML informa otros precios: las de catálogo y las que tienen sugerencias. Son pocas; del resto no da nada.
async function etmanConCompetencia(pedir, uid) {
    await costos.preparar();
    const l = await costos.listar(uid), m = l.campos.indexOf('mla'), p = l.campos.indexOf('prov'), deEtman = l.filas.filter(f => f[p] === 'etman').map(f => f[m]);
    if (!deEtman.length) return [];
    const s = exigir(await pedir(`/suggestions/user/${uid}/items`), 'las sugerencias de precio'), con = new Set([...await listarActivas(pedir, uid, '&catalog_listing=true'), ...(s.items || [])]);
    return deEtman.filter(x => con.has(x));
}
// Precios de la competencia de cada cubierta y de lo de Etman. 404 = ML no tiene publicaciones comparables.
async function leerCompetencia(pedir, uid) {
    let etman = [], falta = null;
    try { etman = await etmanConCompetencia(pedir, uid); } catch (e) { if (e.fatal) throw e; falta = e.message; }   // las cubiertas se leen igual
    const pend = await db.q(`select mla from publicaciones where uid = $1 and estado = 'active' and (categoria = any($2::text[]) or mla = any($3::text[])) order by mla`, [uid, competencia.CUBIERTAS, etman]);
    let leidas = 0;
    for (const lote of lotes(pend, 200)) {
        const filas = [];
        await ml.mapLimit(lote, CFG.paralelo, async ({ mla }) => {
            const c = await pedir(`/items/${mla}/price_to_win?version=v2`), s = await pedir(`/suggestions/items/${mla}/details`);
            if ((c.ok || c.status === 404) && (s.ok || s.status === 404)) filas.push({ mla, c: competencia.resumir(c.ok && c.data, s.ok && s.data) });
        });
        if (filas.length) await db.q(`update publicaciones p set competencia = n.c, competencia_fecha = now()
            from jsonb_to_recordset($1::jsonb) as n(mla text, c jsonb) where p.mla = n.mla`, [JSON.stringify(filas)]);
        leidas += filas.length;
        if (!filas.length) break;
    }
    return { pedidas: pend.length, leidas, falta };
}

// Campañas y anuncios de Product Ads, últimos 30 días cerrados. Si falla se conserva lo anterior y el resto sigue.
async function leerPublicidad(pedir, uid) {
    const dia = (n) => new Date(Date.now() - n * DIA).toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' });
    const desde = dia(30), hasta = dia(1);
    try {
        const r = await publicidad.leer(pedir, desde, hasta);
        if (r.falta) return r;
        await db.q(`insert into publicidad (uid, desde, hasta, campanas, anuncios) values ($1, $2, $3, $4::jsonb, $5::jsonb)
            on conflict (uid) do update set fecha = now(), desde = excluded.desde, hasta = excluded.hasta, campanas = excluded.campanas, anuncios = excluded.anuncios`,
        [uid, desde, hasta, JSON.stringify(r.campanas), JSON.stringify(r.anuncios)]);
        return { leidos: r.anuncios.length };
    } catch (e) {
        if (e.fatal) throw e;
        return { falta: e.message };
    }
}

// Se compara contra todas las cuentas, pero cada una guarda solo sus avisos
async function buscarPreciosRaros(uid) {
    const filas = await db.q(`select mla, uid, sku, titulo, precio::float as precio from publicaciones where estado = 'active'`);
    const antes = await db.q(`select distinct on (mla) mla, antes::float as antes from cambios
        where uid = $1 and campo = 'precio' and antes is not null and fecha > now() - interval '20 hours' order by mla, fecha`, [uid]);
    const raros = preciosRaros(filas, Object.fromEntries(antes.map(a => [a.mla, a.antes]))).filter(r => r.uid === String(uid));
    if (!raros.some(r => r.tipo === 'barato')) return raros.slice(0, 100);
    let porMla = {};
    try {
        await costos.preparar();
        const l = await costos.listar(uid), i = l.campos.indexOf('mla');
        porMla = Object.fromEntries(l.filas.map(f => [f[i], Object.fromEntries(l.campos.map((c, k) => [c, f[k]]))]));
    } catch (e) { console.error('precios raros sin costos:', e.message); }   // sin costos se avisan todos
    return descartarConCosto(raros, porMla, costos.mismoProducto).slice(0, 100);
}

async function armarResumen(uid) {
    const [r] = await db.q(`with p as (
            select *, stock > 0 as con_stock, exists (select 1 from ventas v where v.mla = publicaciones.mla and v.estado <> 'cancelled'
                and v.fecha > now() - make_interval(days => $2)) as vendio
            from publicaciones where uid = $1 and estado = 'active'),
        quietas as (select * from p where con_stock and not vendio and creada < now() - make_interval(days => $2)),
        por_sku as (select sku, bool_or(tipo = 'gold_pro' or exists (select 1 from unnest(etiquetas) e where e like '%x_campaign')) as cuotas
            from p where sku is not null and con_stock group by sku)
        select (select count(*) from p)::int as activas,
            (select count(*) from p where not con_stock)::int as "sinStock",
            (select count(*) from quietas)::int as "sinVentas",
            (select count(*) from quietas where visitas30 = 0)::int as "sinVentasSinVisitas",
            (select count(*) from quietas where visitas30 > 0)::int as "sinVentasConVisitas",
            (select count(*) from quietas where visitas30 is null)::int as "sinVentasVisitasPendientes",
            (select count(*) from p where con_stock and (precio_lista is null or precio_lista <= precio))::int as "sinPromocion",
            (select count(*) from p where fotos < $3)::int as "pocasFotos",
            (select count(*) from por_sku where not cuotas)::int as "skusSinCuotas",
            (select coalesce(sum(unidades), 0) from ventas where uid = $1 and estado <> 'cancelled' and fecha > now() - interval '7 days')::int as "unidades7",
            (select coalesce(sum(unidades), 0) from ventas where uid = $1 and estado <> 'cancelled' and fecha > now() - interval '14 days' and fecha <= now() - interval '7 days')::int as "unidades7Previas",
            (select count(*) from cambios where uid = $1 and campo = 'precio' and fecha > now() - interval '20 hours')::int as "cambiosPrecio"`,
    [uid, CFG.diasSinVentas, CFG.pocasFotos]);
    const datos = { ...r, diasSinVentas: CFG.diasSinVentas, pocasFotosMenosDe: CFG.pocasFotos, preciosRaros: await buscarPreciosRaros(uid) };
    await db.q(`insert into resumenes (uid, dia, datos) values ($1, (now() at time zone 'America/Argentina/Buenos_Aires')::date, $2::jsonb)
        on conflict (uid, dia) do update set datos = excluded.datos`, [uid, JSON.stringify(datos)]);
    return datos;
}

async function correrCuenta(uid, avisar, forzar) {
    // Hay varios intentos por día, porque GitHub se atrasa o saltea alguno: si hoy ya salió bien, no se repite
    const [hoy] = await db.q(`select 1 from corridas where uid = $1 and estado = 'completa'
        and (inicio at time zone 'America/Argentina/Buenos_Aires')::date = (now() at time zone 'America/Argentina/Buenos_Aires')::date`, [uid]);
    if (hoy && !forzar) { avisar('ya se actualizó hoy'); return 'completa'; }
    const [{ id }] = await db.q('insert into corridas (uid) values ($1) returning id', [uid]);
    const detalle = {};
    const cerrar = (estado) => db.q('update corridas set fin = now(), estado = $2, detalle = $3::jsonb where id = $1', [id, estado, JSON.stringify(detalle)]);
    try {
        const pedir = clienteML(uid);
        const avisos = [];
        const ids = await listarActivas(pedir, uid);
        detalle.listadas = ids.length;
        // Cero publicaciones es casi seguro una falla: sin este corte se marcarían todas como inactivas
        if (!ids.length) throw new Error('Mercado Libre devolvió el listado vacío');
        avisar(`${ids.length} publicaciones activas`);
        const filas = await leerPublicaciones(pedir, ids);
        detalle.leidas = filas.length;
        if (filas.length < ids.length * 0.5) throw new Error(`solo se pudieron leer ${filas.length} de ${ids.length} publicaciones`);
        await guardarPublicaciones(uid, filas);
        await marcarInactivas(uid, ids);
        if (filas.length < ids.length) avisos.push(`${ids.length - filas.length} publicaciones no se pudieron leer`);
        avisar(`${filas.length} publicaciones leídas`);
        detalle.ventas = await leerVentas(pedir, uid, Date.now());
        avisar('ventas leídas');
        detalle.comisiones = await leerComisiones(pedir, uid);
        const e = await leerEnvios(pedir, uid);
        detalle.envios = e.leidos;
        if (e.leidos < e.pedidos * 0.95) avisos.push(`faltó el costo de envío de ${e.pedidos - e.leidos} publicaciones`);
        if (detalle.comisiones < filas.length * 0.95) avisos.push(`faltó la comisión de ${filas.length - detalle.comisiones} publicaciones`);
        avisar('comisiones y envíos leídos');
        const q = await leerCalidad(pedir, uid);
        detalle.calidad = q.leidas;
        if (q.leidas < q.pedidas * 0.95) avisos.push(`faltó la calidad de ${q.pedidas - q.leidas} publicaciones`);
        avisar('calidad leída');
        const k = await leerCompetencia(pedir, uid);
        detalle.competencia = k.leidas;
        if (k.leidas < k.pedidas * 0.95) avisos.push(`faltó la competencia de ${k.pedidas - k.leidas} publicaciones`);
        if (k.falta) avisos.push(`no se pudo leer la competencia de Etman (${k.falta})`);
        avisar('competencia leída');
        const a = await leerPublicidad(pedir, uid);
        detalle.anuncios = a.leidos || 0;
        if (a.falta && a.falta !== 'sin publicidad') avisos.push(`no se pudo leer la publicidad (${a.falta})`);
        avisar('publicidad leída');
        const v = await leerVisitas(pedir, uid);
        detalle.visitas = v.leidas;
        if (v.leidas < v.pedidas) avisos.push(`faltaron visitas de ${v.pedidas - v.leidas} publicaciones`);
        await armarResumen(uid);
        detalle.avisos = avisos;
        // Pocas sin leer es normal (publicaciones que se cierran en el medio); muchas, no
        const estado = filas.length < ids.length * 0.98 || v.leidas < v.pedidas * 0.9 ? 'parcial' : 'completa';
        await cerrar(estado);
        avisar(estado + (avisos.length ? ': ' + avisos.join('; ') : ''));
        return estado;
    } catch (e) {
        detalle.error = e.message;
        await cerrar('error');
        avisar('ERROR: ' + e.message);
        return 'error';
    }
}

async function correr({ forzar = false, log = console.log } = {}) {
    if (!db.activa()) throw new Error('Faltan DATABASE_URL o CLAVE_APP');
    enMemoria.clear();
    await db.asegurarEsquema();
    // Sin ML_CUENTAS (así corre en GitHub) se usan las cuentas conectadas: a la base solo entran las habilitadas
    const uids = cuentas.permitidas().length ? cuentas.permitidas() : (await db.q('select uid from ml_cuentas order by conectada')).map(c => String(c.uid));
    if (!uids.length) throw new Error('Todavía no hay cuentas conectadas: entrá a la app y tocá "Conectar Mercado Libre"');
    // Corridas que quedaron colgadas (por ejemplo, si GitHub cortó la tarea)
    await db.q(`update corridas set estado = 'error', fin = now(), detalle = detalle || '{"error":"la tarea se cortó"}' where estado = 'en_curso' and inicio < now() - interval '3 hours'`);
    const estados = await Promise.all(uids.map((uid, i) => correrCuenta(uid, (m) => log(`[cuenta ${i + 1}] ${m}`), forzar)));
    return estados;
}

module.exports = { correr, CFG };

if (require.main === module) {
    correr({ forzar: process.argv.includes('--forzar') })
        .then(es => { process.exitCode = es.includes('error') ? 1 : 0; })
        .catch(e => { console.error(e.message); process.exitCode = 1; });
}
