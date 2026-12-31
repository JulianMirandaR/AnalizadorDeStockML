// Product Ads: cruza lo que gasta cada anuncio con lo que deja cada venta y propone qué sacar, mover o agregar.
// Son propuestas para que las aplique una persona: acá no se modifica ninguna campaña.
const db = require('./db');
const costos = require('./costos');
const competencia = require('./competencia');

const REGLAS = {
    ventasEsperadas: 3,  // con clics para 3 ventas (según el promedio de la cuenta) ya se puede juzgar un anuncio
    aire: 1.5,           // para agregar uno nuevo, tiene que quedar 1,5 veces lo que la campaña acepta gastar
    subaMaxima: 0.15,    // no se propone subir el precio más que esto
    parecido: 0.05,      // si ninguna campaña tiene productos así, no se inventa un destino
    agregar: 200
};
const plata = (x) => '$ ' + Math.round(x).toLocaleString('es-AR');
const pct = (x) => (Math.round(x * 10) / 10).toLocaleString('es-AR') + '%';

// Precio con el que la venta cubre además la publicidad (acos = % de la venta que se va en anuncios)
function precioCubre(p, acos) {
    const s = Math.abs(p.precio - p.minimo) > 1 ? p.queda / (p.precio - p.minimo) : 0.8, neto = s > 0.4 && s <= 1 ? s : 0.8;
    const x = p.minimo * neto / (neto - acos / 100);
    return neto > acos / 100 && x > p.precio && x <= p.precio * (1 + REGLAS.subaMaxima) ? Math.ceil(x) : null;
}

function analizar(anuncios, campanas, pubs) {
    const camp = new Map(campanas.map(c => [String(c.id), c])), pub = new Map(pubs.map(p => [p.mla, p]));
    const andan = campanas.filter(c => c.estado === 'active' && c.objetivo > 0);
    const clics = anuncios.reduce((s, a) => s + a.clics, 0), conv = clics ? anuncios.reduce((s, a) => s + a.unidades, 0) / clics : 0;
    const margen = (p) => p && p.queda != null && p.precio > 0 ? 100 * p.queda / p.precio : null;

    // Qué tipo de productos tiene cada campaña, para proponer la más parecida
    const marcas = [...new Set(anuncios.map(a => a.marca).filter(m => m && m.length > 2))].sort((a, b) => b.length - a.length);
    const marcaDe = (a, p) => (a && a.marca) || marcas.find(m => ((p && p.titulo) || '').toLowerCase().includes(m.toLowerCase())) || null;
    const perfil = new Map(andan.map(c => [String(c.id), { n: 0, marca: {}, categoria: {}, prov: {} }]));
    anuncios.forEach(a => {
        const f = a.estado === 'active' && perfil.get(String(a.campana)); if (!f) return;
        const p = pub.get(a.mla) || {}; f.n++;
        [['marca', marcaDe(a, p)], ['categoria', p.categoria], ['prov', p.prov]].forEach(([k, v]) => { if (v) f[k][v] = (f[k][v] || 0) + 1; });
    });
    // La campaña más parecida entre las que no aceptan gastar más que `tope` (% de la venta)
    const destino = (a, p, tope, menos) => {
        let mejor = null;
        andan.filter(c => c.objetivo <= tope && String(c.id) !== String(menos)).forEach(c => {
            const f = perfil.get(String(c.id)), q = (k, v) => v && f.n ? (f[k][v] || 0) / f.n : 0;
            const parecido = 2 * q('marca', marcaDe(a, p)) + q('categoria', p && p.categoria) + q('prov', p && p.prov), puntos = parecido + c.objetivo / 1000;
            if (parecido >= REGLAS.parecido && (!mejor || puntos > mejor.puntos)) mejor = { c, puntos };
        });
        return mejor && mejor.c;
    };

    const filas = anuncios.map(a => {
        const p = pub.get(a.mla), c = camp.get(String(a.campana)), m = margen(p), objetivo = c ? c.objetivo : null;
        const resultado = m == null ? null : a.venta * m / 100 - a.gasto, probado = a.clics * conv >= REGLAS.ventasEsperadas;
        const f = { mla: a.mla, titulo: (p && p.titulo) || a.titulo, sku: p && p.sku, precio: p ? p.precio : a.precio, cant: p ? p.cant : null, stock: p ? p.stock : null, campana: c ? c.nombre : null,
            gasto: a.gasto, clics: a.clics, venta: a.venta, unidades: a.unidades, solas: a.organicas, margen: m, resultado, destino: null, sugerido: null };
        const pon = (grupo, hacer, mas) => Object.assign(f, { grupo, hacer }, mas);
        if (a.estado !== 'active' || !p) return pon('detenido', 'Nada: el anuncio está detenido (pausada, sin stock o fuera de campaña)');
        if (c && c.estado !== 'active') return pon('detenido', 'Nada: su campaña está pausada');
        if (probado && !a.unidades) return pon('sacar', `Sacarla: ${a.clics} clics y ninguna venta`);
        if (m == null) return pon('sincosto', 'Cargar o revisar el costo para saber si conviene');
        // Si con una suba chica alcanza, esa es la primera opción
        const acos = probado && a.venta > 0 ? 100 * a.gasto / a.venta : objetivo || 0;
        const sube = precioCubre(p, acos);
        const salir = (porque) => sube ? pon('precio', `Subirla a ${plata(sube)} (+${pct(100 * (sube / p.precio - 1))}) o sacarla: ${porque}`, { sugerido: sube }) : pon('sacar', `Sacarla: ${porque}`);
        if (m <= 0) return salir('pierde plata aun sin anuncio');
        if ((objetivo && objetivo > m) || (probado && resultado < 0)) {
            const d = destino(a, p, m, a.campana), porque = objetivo > m ? `la campaña acepta gastar ${pct(objetivo)} y le queda ${pct(m)}` : `gasta ${pct(acos)} y le queda ${pct(m)}`;
            // Solo sirve mudarla a una campaña más exigente que la actual
            if (d && d.objetivo < objetivo) return pon('mover', `Pasarla a «${d.nombre}» (gasta hasta ${pct(d.objetivo)}): ${porque}`, { destino: d.nombre });
            return salir(porque);
        }
        if (a.unidades >= 2 && resultado > 0) {
            const d = destino(a, p, m / REGLAS.aire, a.campana);
            if (d && d.objetivo > objetivo) return pon('mover', `Rinde bien: pasarla a «${d.nombre}» (gasta hasta ${pct(d.objetivo)}) para que se muestre más`, { destino: d.nombre });
            return pon('bien', 'Dejarla: vende y cubre la publicidad');
        }
        return pon('esperar', probado ? 'Dejarla: cubre la publicidad' : 'Esperar: todavía tiene pocos clics para decidir');
    });

    // Las que se venden solas, tienen margen y no se están publicitando
    const corriendo = new Set(filas.filter(f => f.grupo !== 'detenido').map(f => f.mla)), dato = new Map(anuncios.map(a => [a.mla, a]));
    const minimo = Math.min(...andan.map(c => c.objetivo)); // sin campañas activas da Infinity: no propone agregar
    const nuevas = pubs.filter(p => !corriendo.has(p.mla) && p.stock > 1 && p.vendidas > 0 && margen(p) > 0).map(p => {
        const m = margen(p), a = dato.get(p.mla), d = destino(a, p, m / REGLAS.aire);
        if (!d && m / REGLAS.aire < minimo) return null; // no le queda margen para ninguna campaña
        return { mla: p.mla, titulo: p.titulo, sku: p.sku, precio: p.precio, cant: p.cant, stock: p.stock, campana: null, gasto: a ? a.gasto : 0, clics: a ? a.clics : 0, venta: a ? a.venta : 0,
            unidades: a ? a.unidades : 0, solas: p.vendidas, margen: m, resultado: null, destino: d ? d.nombre : null, sugerido: null, grupo: 'agregar',
            hacer: `${d ? `Agregarla a «${d.nombre}»` : `Agregarla a una campaña que gaste hasta ${pct(m / REGLAS.aire)}`}: vendió ${p.vendidas} u. en 90 días y le queda ${pct(m)}`,
            orden: p.vendidas * p.precio * (m - (d ? d.objetivo : minimo)) };
    }).filter(Boolean).sort((x, y) => y.orden - x.orden).slice(0, REGLAS.agregar);
    const agregadas = new Set(nuevas.map(n => n.mla));
    const todas = [...filas.filter(f => !agregadas.has(f.mla)), ...nuevas];

    const resumen = campanas.map(c => {
        const l = anuncios.filter(a => String(a.campana) === String(c.id)), con = l.map(a => [a, margen(pub.get(a.mla))]).filter(x => x[1] != null);
        const venta = con.reduce((s, [a]) => s + a.venta, 0);
        return { id: String(c.id), nombre: c.nombre, estado: c.estado, objetivo: c.objetivo, presupuesto: c.presupuesto, gasto: c.gasto, venta: c.venta, unidades: c.unidades,
            anuncios: l.filter(a => a.estado === 'active').length, acos: c.venta ? 100 * c.gasto / c.venta : null, margen: venta ? con.reduce((s, [a, m]) => s + a.venta * m, 0) / venta : null,
            resultado: con.length ? con.reduce((s, [a, m]) => s + a.venta * m / 100 - a.gasto, 0) : null, medido: c.gasto ? con.reduce((s, [a]) => s + a.gasto, 0) / c.gasto : 0 };
    }).sort((a, b) => (b.estado === 'active') - (a.estado === 'active') || b.gasto - a.gasto);
    return { filas: todas, campanas: resumen };
}

const CAMPOS = ['mla', 'sku', 'titulo', 'precio', 'cant', 'stock', 'campana', 'gasto', 'clics', 'venta', 'unidades', 'solas', 'margen', 'resultado', 'grupo', 'hacer', 'destino', 'sugerido', 'comp'];
async function listar(uid) {
    await costos.preparar();
    const [guardado] = await db.q('select desde::text as desde, hasta::text as hasta, campanas, anuncios from publicidad where uid = $1', [uid]);
    if (!guardado) return { sinDatos: true };
    const [extra, c] = await Promise.all([
        db.q(`select p.mla, p.categoria, coalesce(v.u, 0)::int as vendidas from publicaciones p
            left join (select mla, sum(unidades) as u from ventas where estado <> 'cancelled' and fecha > now() - interval '90 days' group by mla) v on v.mla = p.mla
            where p.uid = $1 and p.estado = 'active'`, [uid]),
        costos.listar(uid)
    ]);
    const mas = new Map(extra.map(e => [e.mla, e]));
    const pubs = c.filas.map(v => {
        const x = Object.fromEntries(c.campos.map((k, i) => [k, v[i]]));
        return { vendidas: 0, ...x, ...mas.get(x.mla), queda: x.grupo === 'dudoso' ? null : x.queda };
    });
    const r = analizar(guardado.anuncios, guardado.campanas, pubs);
    // Qué cobran otros por la misma cubierta (por unidad: no sirve para los kits)
    const k = await competencia.listar(uid, c), rivales = new Map(k.skus.flatMap(s => s.mlas.map(mla => [mla, s.rivales])));
    const dia = k.competencia && new Date(k.competencia).toLocaleDateString('sv-SE', { timeZone: 'America/Argentina/Buenos_Aires' });
    r.filas.forEach(f => { f.comp = f.cant > 1 || !rivales.has(f.mla) ? null : { fecha: dia, precios: rivales.get(f.mla).map(r => r[4] ? [r[0], r[4]] : [r[0]]) }; });
    return { desde: guardado.desde, hasta: guardado.hasta, campanas: r.campanas, campos: CAMPOS, filas: r.filas.map(f => CAMPOS.map(k => f[k] == null ? null : f[k])) };
}

// ---------- lectura (la usa la revisión diaria) ----------
const METRICAS = 'clicks,prints,cost,direct_amount,total_amount,units_quantity,organic_units_quantity';
async function leer(pedir, desde, hasta) {
    const pag = (v) => ({ 'Api-Version': v });
    const quien = await pedir('/advertising/advertisers?product_id=PADS', pag('1'));
    const adv = quien.ok && ((quien.data && quien.data.advertisers) || []).find(x => x.site_id === 'MLA');
    if (!adv) return { falta: quien.status === 401 || quien.status === 403 ? 'permiso' : quien.ok || quien.status === 404 ? 'sin publicidad' : 'respuesta ' + quien.status };
    const base = `/advertising/MLA/advertisers/${adv.advertiser_id}/product_ads`, fechas = `date_from=${desde}&date_to=${hasta}&metrics=${METRICAS}`;
    const todo = async (ruta, corte) => {
        const l = [];
        for (let offset = 0; offset < 9500; offset += 500) {
            const r = await pedir(`${base}/${ruta}&limit=500&offset=${offset}`, pag('2'));
            if (!r.ok || !r.data || !Array.isArray(r.data.results)) throw new Error(`Mercado Libre respondió ${r.status} al leer la publicidad`);
            l.push(...r.data.results);
            if (r.data.results.length < 500 || (corte && corte(r.data.results[r.data.results.length - 1]))) break;
        }
        return l;
    };
    const m = (x) => x.metrics || {}, num = (x) => Number(x) || 0;
    const [cs, gastan, activos] = await Promise.all([
        todo(`campaigns/search?${fechas}`),
        todo(`ads/search?${fechas}&sort_by=cost&sort=desc`, a => !num(m(a).cost)),
        todo(`ads/search?${fechas}&filters[statuses]=active`)
    ]);
    const anuncios = new Map();
    [...gastan.filter(a => num(m(a).cost)), ...activos].forEach(a => anuncios.set(a.item_id, {
        mla: a.item_id, campana: a.campaign_id, estado: a.status, titulo: a.title, precio: a.price, marca: a.brand_value_name || null,
        gasto: num(m(a).cost), clics: num(m(a).clicks), vistas: num(m(a).prints), venta: num(m(a).total_amount), directa: num(m(a).direct_amount),
        unidades: num(m(a).units_quantity), organicas: num(m(a).organic_units_quantity)
    }));
    return {
        campanas: cs.map(c => ({ id: String(c.id), nombre: c.name, estado: c.status, objetivo: num(c.acos_target) || null, presupuesto: num(c.daily_budget || c.budget),
            gasto: num(m(c).cost), venta: num(m(c).total_amount), unidades: num(m(c).units_quantity) })),
        anuncios: [...anuncios.values()]
    };
}

module.exports = { listar, analizar, leer, REGLAS };
