// Competencia de las cubiertas y de los productos de Etman: precios de publicaciones comparables y de quien gana el catálogo, según Mercado Libre.
// La lee la revisión diaria; acá se junta por SKU con nuestros precios y costos. No modifica nada.
const db = require('./db');
const costos = require('./costos');
const { limpiar } = require('./mismo_producto');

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
const clavePrecio = (titulo, precio) => (costos.medida(titulo) || limpiar(titulo)) + '|' + Math.round(precio);

// Rivales de un SKU: [precio, título, vendidas, producto de catálogo si es quien lo gana, publicación]
// Se descartan nuestras propias publicaciones, otras medidas y las que traen otra cantidad. En las cubiertas se compara
// por unidad (cant 1); en lo de Etman, la publicación entera contra otra que traiga lo mismo.
function rivalesDe(pubs, nuestras, propias) {
    const r = new Map(), ganadores = [];
    pubs.filter(p => p.cant === 1 && p.comp).forEach(p => {
        const m = costos.medida(p.titulo), trae = p.etman ? costos.unidadesTitulo(p.titulo) : 1;
        (p.comp.o || []).forEach(([precio, titulo, vendidas]) => {
            const suya = costos.medida(titulo);
            if (costos.unidadesTitulo(titulo) !== trae || (m && suya && m !== suya) || propias.has(clavePrecio(titulo, precio)) || (!suya && propias.has(clavePrecio(p.titulo, precio)))) return;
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
    const costo = new Map(c.filas.map(v => { const x = Object.fromEntries(c.campos.map((k, i) => [k, v[i]])); return [x.mla, x]; }));
    const deEtman = [...costo.values()].filter(x => x.prov === 'etman').map(x => x.mla);
    const [pubs, todas] = await Promise.all([
        db.q(`select p.mla, p.sku, p.titulo, p.precio::float as precio, p.precio_lista::float as lista, coalesce(p.stock, 0) as stock, p.catalogo, p.actualizada, p.categoria = any($2::text[]) as cubierta,
                p.comision::float as comision, p.cuotas::float as cuotas, p.cargo_fijo::float as fijo, p.envio::float as envio, p.competencia_fecha as leida,
                case when p.competencia_fecha > now() - make_interval(days => $3) then p.competencia end as comp, coalesce(v.u, 0)::int as vendidas
            from publicaciones p left join (select mla, sum(unidades) as u from ventas where estado <> 'cancelled' and fecha > now() - interval '90 days' group by mla) v on v.mla = p.mla
            where p.uid = $1 and p.estado = 'active' and (p.categoria = any($2::text[]) or p.mla = any($4::text[])) and p.sku is not null and p.precio > 0 order by p.mla`, [uid, CUBIERTAS, DIAS_VALIDOS, deEtman]),
        db.q(`select mla, titulo, precio::float as precio from publicaciones where estado = 'active' and precio > 0`)
    ]);
    const nuestras = new Set(todas.map(p => p.mla)), propias = new Set(todas.map(p => clavePrecio(p.titulo, p.precio)));
    const grupos = new Map();
    pubs.forEach(p => {
        const x = costo.get(p.mla) || {}, dudoso = x.grupo === 'dudoso';
        Object.assign(p, { cant: x.cant || Math.max(costos.partirSku(p.sku).cant, costos.unidadesTitulo(p.titulo)), unidad: dudoso ? null : x.unidad, detalle: x.detalle, minimo: dudoso ? null : x.minimo, duda: dudoso });
        p.etman = !p.cubierta;
        // Lo de Etman va por publicación entera, así que no se junta el suelto con el kit
        if (p.etman) Object.assign(p, { trae: p.cant, cant: 1, unidad: dudoso || p.envio == null || p.comision == null ? null : x.costo });
        const k = p.etman ? `${String(p.sku).trim().toUpperCase()}|${p.trae}` : base(p.sku); grupos.has(k) ? grupos.get(k).push(p) : grupos.set(k, [p]);
    });
    const impuestos = c.cargos.impuestos + c.cargos.cupones, por = (v, n) => v == null ? null : Math.round(v / n * 100) / 100;
    // De Etman van solo las que tienen con qué comparar: de la mayoría Mercado Libre no informa otros precios
    const conDatos = (p) => p.comp && (p.comp.w || p.comp.g || (p.comp.o || []).length);
    const vistos = new Set();
    const skus = [...grupos].filter(([, ps]) => !ps[0].etman || ps.some(conDatos)).map(([k, ps]) => {
        const sku = ps[0].etman && !vistos.has(k.split('|')[0]) ? k.split('|')[0] : k.replace('|', ' x'); vistos.add(sku);
        const sueltas = ps.filter(p => p.cant === 1), pool = sueltas.length ? sueltas : ps;
        // Nuestra mejor oferta: la publicación con menor precio por unidad
        const m = pool.reduce((a, b) => b.precio / b.cant < a.precio / a.cant ? b : a);
        return {
            sku, tipo: m.etman ? 'etman' : 'cubierta', desc: (!m.etman && m.detalle) || m.titulo, title: m.titulo, mla: m.mla, catalogo: m.catalogo || (ps.find(p => p.catalogo) || {}).catalogo || null,
            precio: por(m.precio, m.cant), enPromo: m.lista > m.precio, esKit: m.cant > 1, mlas: ps.map(p => p.mla), stock: Math.max(...ps.map(p => p.stock)),
            ventas: ps.reduce((s, p) => s + p.vendidas * p.cant, 0), costo: m.unidad == null ? null : m.unidad, duda: m.duda,
            com: m.comision == null ? null : m.comision + (m.cuotas || 0), impuestos, fijo: por(m.fijo || 0, m.cant), envio: por(m.envio, m.cant),
            rivales: rivalesDe(ps, nuestras, propias), ganaCatalogo: catalogoDe(ps)
        };
    });
    const max = (l) => l.length ? new Date(Math.max(...l)).toISOString() : null;
    return { leido: max(pubs.map(p => +new Date(p.actualizada))), competencia: max(pubs.filter(p => p.comp).map(p => +new Date(p.leida))), skus };
}

module.exports = { CUBIERTAS, resumir, rivalesDe, catalogoDe, listar, base };
