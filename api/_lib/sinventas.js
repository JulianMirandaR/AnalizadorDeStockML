// Publicaciones activas con stock que no vendieron en los últimos días: motivo probable y qué conviene
// hacer. Son sugerencias para que las aplique una persona: acá no se modifica nada en Mercado Libre.
const db = require('./db');
const { CUBIERTAS } = require('./competencia');
const propio = require('./stock_propio');

const REGLAS = { dias: 90, nueva: 30, pocasVisitas: 10, pocasFotos: 4 };

function analizar(p) {
    const mejoras = [];
    if (p.fotos < REGLAS.pocasFotos) mejoras.push(p.fotos ? `Agregar fotos (tiene ${p.fotos})` : 'Agregar fotos (no tiene)');
    if (!p.promo) mejoras.push('Sumarla a una promoción');
    if (p.edad != null && p.edad < REGLAS.nueva) return { grupo: 'nueva', hacer: ['Esperar: es muy reciente', ...mejoras] };
    if (p.otraVende) return { grupo: 'otra', hacer: [`No urge: el mismo SKU vendió ${p.otraVende} u. por otra publicación`] };
    if (p.visitas == null) return { grupo: 'medir', hacer: ['Esperar las visitas para saber el motivo', ...mejoras] };
    if (p.visitas < REGLAS.pocasVisitas) return { grupo: 'nadie', hacer: ['Revisar título, categoría y ficha técnica', ...mejoras] };
    return { grupo: 'miran', hacer: [p.catalogo ? 'Ver si el precio gana en el catálogo' : 'Comparar el precio con la competencia', ...mejoras] };
}

async function listar(uid, codigos = new Map()) {
    const filas = await db.q(`with vend as (
            select mla, max(fecha) as ultima, coalesce(sum(unidades) filter (where fecha > now() - make_interval(days => $2)), 0)::int as u
            from ventas where estado <> 'cancelled' group by mla),
        por_sku as (select p.sku, sum(v.u)::int as u from vend v join publicaciones p on p.mla = v.mla where p.uid = $1 and p.sku is not null and v.u > 0 group by p.sku)
        select p.mla, p.sku, p.titulo, p.precio::float as precio, p.fotos, coalesce(p.categoria = any($3::text[]), false) as cubierta, p.visitas30 as visitas, p.catalogo is not null as catalogo,
            coalesce(p.precio_lista > p.precio, false) as promo,
            floor(extract(epoch from now() - p.creada) / 86400)::int as edad,
            floor(extract(epoch from now() - v.ultima) / 86400)::int as "ultimaVenta", s.u as "otraVende"
        from publicaciones p left join vend v on v.mla = p.mla left join por_sku s on s.sku = p.sku
        where p.uid = $1 and p.estado = 'active' and p.stock > 0 and coalesce(v.u, 0) = 0
        order by p.precio * p.stock desc nulls last, p.mla`, [uid, REGLAS.dias, CUBIERTAS]);
    return filas.map(p => ({ ...p, ...analizar(p), ...propio.stockDe(p, codigos) }));
}

// Vercel no deja responder más de 4,5 MB: cada publicación viaja como una lista de valores y los textos
// repetidos (recomendaciones) van una sola vez. La página lo rearma en sinventas.js.
const CAMPOS = ['mla', 'sku', 'titulo', 'precio', 'stock', 'origen', 'fotos', 'visitas', 'promo', 'edad', 'ultimaVenta', 'grupo', 'hacer'];
function compactar(filas) {
    const textos = [], pos = new Map();
    const indice = (t) => { if (!pos.has(t)) pos.set(t, textos.push(t) - 1); return pos.get(t); };
    return { campos: CAMPOS, filas: filas.map(f => CAMPOS.map(c => c === 'hacer' ? f.hacer.map(indice) : f[c])), textos };
}

module.exports = { listar, analizar, compactar, REGLAS };
