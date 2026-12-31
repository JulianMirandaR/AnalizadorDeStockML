// Competencia de las cubiertas: precios de publicaciones comparables y de quien gana el catálogo, según Mercado Libre.
// La lee la revisión diaria; acá se junta por SKU con nuestros precios y costos. No modifica nada.
const db = require('./db');
const costos = require('./costos');

const CUBIERTAS = ['MLA22195', 'MLA437316']; // auto y camioneta, camión
const DIAS_VALIDOS = 3; // más viejo que esto no sirve para decidir un precio

// Lo que se guarda por publicación: e = estado en el catálogo, g = precio para ganar, w = [publicación, precio] que gana,
// o = publicaciones comparables [precio, título, vendidas]
function resumir(catalogo, sugerencia) {
    const c = catalogo || {}, w = c.winner, l = (sugerencia && sugerencia.metadata && sugerencia.metadata.graph) || [];
    return {
        e: c.status || null, g: c.price_to_win > 0 ? c.price_to_win : null, w: w && w.item_id && w.price > 0 ? [w.item_id, w.price] : null,
        o: l.filter(x => x && x.price && x.price.amount > 0).map(x => [x.price.amount, String((x.info && x.info.title) || '').slice(0, 80), (x.info && x.info.sold_quantity) || 0])
    };
}

const base = (sku) => costos.partirSku(sku).codigo.toUpperCase();
const clavePrecio = (titulo, precio) => (costos.medida(titulo) || '') + '|' + Math.round(precio);

// Rivales de un SKU: [precio, título, vendidas, producto de catálogo si es quien lo gana, publicación]
// Se descartan nuestras propias publicaciones, los kits y otras medidas.
function rivalesDe(pubs, nuestras, propias) {
    const r = new Map(), ganadores = [];
    pubs.filter(p => p.cant === 1 && p.comp).forEach(p => {
        const m = costos.medida(p.titulo);
        (p.comp.o || []).forEach(([precio, titulo, vendidas]) => {
            const suya = costos.medida(titulo);
            if (costos.unidadesTitulo(titulo) > 1 || (m && suya && m !== suya) || propias.has(clavePrecio(titulo, precio)) || (!suya && propias.has(clavePrecio(p.titulo, precio)))) return;
            r.set(titulo + '|' + Math.round(precio), [precio, titulo, vendidas, null, null]);
        });
        if (p.comp.w && !nuestras.has(p.comp.w[0])) ganadores.push([p.comp.w[1], p.titulo, null, p.catalogo, p.comp.w[0]]);
    });
    const l = [...r.values()];
    ganadores.forEach(g => {
        if (l.some(x => x[4] === g[4])) return;
        // El ganador suele estar también entre las comparables: se muestra una sola vez
        const igual = l.find(x => !x[4] && Math.abs(x[0] - g[0]) < 1);
        if (igual) { igual[3] = g[3]; igual[4] = g[4]; } else l.push(g);
    });
    return l.sort((a, b) => a[0] - b[0]);
}
// Cómo estamos en la página de catálogo: ganando, o la publicación a la que menos le falta para ganar
function catalogoDe(pubs) {
    const con = pubs.filter(p => p.comp && p.cant === 1), gana = con.find(p => ['winning', 'sharing_first_place'].includes(p.comp.e));
    if (gana) return { gana: true, mla: gana.mla };
    const c = con.filter(p => p.comp.e === 'competing' && p.comp.g).sort((a, b) => b.comp.g / b.precio - a.comp.g / a.precio)[0];
    return c ? { gana: false, mla: c.mla, precio: c.precio, para: c.comp.g, minimo: c.minimo } : null;
}

// c: resultado de costos.listar(uid), para no calcularlo dos veces
async function listar(uid, c) {
    c = c || await costos.listar(uid);
    const [pubs, todas] = await Promise.all([
        db.q(`select p.mla, p.sku, p.titulo, p.precio::float as precio, p.precio_lista::float as lista, coalesce(p.stock, 0) as stock, p.catalogo, p.actualizada,
                p.comision::float as comision, p.cuotas::float as cuotas, p.cargo_fijo::float as fijo, p.envio::float as envio, p.competencia_fecha as leida,
                case when p.competencia_fecha > now() - make_interval(days => $3) then p.competencia end as comp, coalesce(v.u, 0)::int as vendidas
            from publicaciones p left join (select mla, sum(unidades) as u from ventas where estado <> 'cancelled' and fecha > now() - interval '90 days' group by mla) v on v.mla = p.mla
            where p.uid = $1 and p.estado = 'active' and p.categoria = any($2::text[]) and p.sku is not null and p.precio > 0 order by p.mla`, [uid, CUBIERTAS, DIAS_VALIDOS]),
        db.q(`select mla, titulo, precio::float as precio from publicaciones where estado = 'active' and categoria = any($1::text[]) and precio > 0`, [CUBIERTAS])
    ]);
    const nuestras = new Set(todas.map(p => p.mla)), propias = new Set(todas.map(p => clavePrecio(p.titulo, p.precio)));
    const costo = new Map(c.filas.map(v => { const x = Object.fromEntries(c.campos.map((k, i) => [k, v[i]])); return [x.mla, x]; }));
    const grupos = new Map();
    pubs.forEach(p => {
        const x = costo.get(p.mla) || {}, dudoso = x.grupo === 'dudoso';
        Object.assign(p, { cant: x.cant || Math.max(costos.partirSku(p.sku).cant, costos.unidadesTitulo(p.titulo)), unidad: dudoso ? null : x.unidad, detalle: x.detalle, minimo: dudoso ? null : x.minimo, duda: dudoso });
        const k = base(p.sku); grupos.has(k) ? grupos.get(k).push(p) : grupos.set(k, [p]);
    });
    const impuestos = c.cargos.impuestos + c.cargos.cupones, por = (v, n) => v == null ? null : Math.round(v / n * 100) / 100;
    const skus = [...grupos].map(([sku, ps]) => {
        const sueltas = ps.filter(p => p.cant === 1), pool = sueltas.length ? sueltas : ps;
        // Nuestra mejor oferta: la publicación con menor precio por unidad
        const m = pool.reduce((a, b) => b.precio / b.cant < a.precio / a.cant ? b : a);
        return {
            sku, desc: m.detalle || m.titulo, title: m.titulo, mla: m.mla, catalogo: m.catalogo || (ps.find(p => p.catalogo) || {}).catalogo || null,
            precio: por(m.precio, m.cant), enPromo: m.lista > m.precio, esKit: m.cant > 1, mlas: ps.map(p => p.mla), stock: Math.max(...ps.map(p => p.stock)),
            ventas: ps.reduce((s, p) => s + p.vendidas * p.cant, 0), costo: m.unidad == null ? null : m.unidad, duda: m.duda,
            com: m.comision == null ? null : m.comision + (m.cuotas || 0), impuestos, fijo: por(m.fijo || 0, m.cant), envio: por(m.envio, m.cant),
            rivales: rivalesDe(ps, nuestras, propias), ganaCatalogo: catalogoDe(ps)
        };
    });
    const max = (l) => l.length ? new Date(Math.max(...l)).toISOString() : null;
    return { leido: max(pubs.map(p => +new Date(p.actualizada))), competencia: max(pubs.filter(p => p.comp).map(p => +new Date(p.leida))), skus };
}

// Resumen para Product Ads. lugar: true si al menos la mitad cobra ese precio o más.
function resumenPara(rivales, sugerido, fecha) {
    if (!rivales.length) return null;
    return { desde: rivales[0][0], vendedores: rivales.length, fecha, auto: true, lugar: sugerido ? rivales.filter(r => r[0] >= sugerido).length * 2 >= rivales.length : null };
}

module.exports = { CUBIERTAS, resumir, rivalesDe, catalogoDe, resumenPara, listar, base };
