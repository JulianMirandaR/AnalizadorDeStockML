// Calidad de las publicaciones según Mercado Libre: puntaje de 0 a 100 y qué falta en cada una.
// La revisión diaria guarda los datos; acá se ordenan y se cruzan con ventas y ganancia. No modifica nada en ML.
const db = require('./db');
const costos = require('./costos');

// Reglas de ML agrupadas en lo que tiene que hacer la persona
const MEJORAS = {
    fotos: ['UP_PICTURES_QUANTITY_MIN'],
    ficha: ['UP_TS_MAIN_QUANTITY', 'UP_TS_MAIN_QUALITY_ADOPTION_AND_PI', 'UP_TS_MAIN_QUALITY_REVIEW_NA'],
    vehiculos: ['UP_HAS_COMPATS'],
    promo: ['UP_HAS_PROMOTIONS'],
    cuotas: ['UP_BEST_FINANCING'],
    video: ['UP_HAS_SHORTS', 'UP_SHORTS_REJECTED'],
    flex: ['UP_MULTI_ORIGIN_FLEX_STOCK', 'UP_ME_FLEX_ITEM_OPTIN', 'UP_MULTI_ORIGIN_ONE_STORE_STOCK'],
    mayorista: ['UP_PRICE_PER_QUANTITY']
};
const deRegla = new Map(Object.entries(MEJORAS).flatMap(([k, l]) => l.map(r => [r, k])));
const agrupar = (reglas) => { const s = new Set((reglas || []).map(r => deRegla.get(r) || 'otra')); return [...Object.keys(MEJORAS), 'otra'].filter(k => s.has(k)); };

// ML puede tardar semanas en volver a evaluar las fotos: si ya tiene las que pide, no se aconseja agregar
const FOTOS_MINIMO = 3;
const faltantes = (reglas, fotos) => agrupar(reglas).filter(k => k !== 'fotos' || fotos == null || fotos < FOTOS_MINIMO);

// Reglas pendientes de la respuesta de ML
function pendientes(d) {
    const s = new Set();
    (d.buckets || []).forEach(b => (b.variables || []).forEach(v => (v.rules || []).forEach(r => { if (r.key && r.status !== 'COMPLETED') s.add(r.key); })));
    return [...s];
}

const CAMPOS = ['mla', 'sku', 'titulo', 'precio', 'stock', 'calidad', 'faltan', 'visitas', 'vendidas', 'queda', 'grupo'];
async function listar(uid) {
    await costos.preparar();
    const [filas, c] = await Promise.all([
        db.q(`select p.mla, p.calidad, p.mejoras, p.fotos, p.visitas30 as visitas, coalesce(v.u, 0)::int as vendidas
            from publicaciones p left join (select mla, sum(unidades) as u from ventas where estado <> 'cancelled' and fecha > now() - interval '90 days' group by mla) v on v.mla = p.mla
            where p.uid = $1 and p.estado = 'active'`, [uid]),
        costos.listar(uid)
    ]);
    const porMla = new Map(filas.map(f => [f.mla, f]));
    const lista = c.filas.map(v => {
        const x = Object.fromEntries(c.campos.map((k, i) => [k, v[i]])), f = porMla.get(x.mla) || {};
        // Con un costo dudoso la ganancia no sirve para aconsejar
        const queda = x.grupo === 'dudoso' ? null : x.queda;
        const o = { ...x, calidad: f.calidad, faltan: f.calidad == null ? null : faltantes(f.mejoras, f.fotos), visitas: f.visitas, vendidas: f.vendidas || 0, queda };
        return CAMPOS.map(k => o[k] == null ? null : o[k]);
    });
    return { campos: CAMPOS, filas: lista };
}

module.exports = { listar, pendientes, agrupar, faltantes, MEJORAS };
