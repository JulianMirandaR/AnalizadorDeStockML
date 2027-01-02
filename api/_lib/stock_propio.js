// Stock de los depósitos propios, cargado por Excel desde "Auditoría stock" y usado también en "Sin ventas". Hay una lista por tipo de producto.
// Lo que no es cubierta ni Lüsqtoff se vende por dropshipping: no tiene stock propio.
const db = require('./db');
const { partirSku } = require('./costos');

const LISTAS = { cubiertas: 'Cubiertas', lusqtoff: 'Lüsqtoff' };
const ES_LUSQTOFF = /l[uü]sqtoff|black series/i;
const ESQUEMA = 'create table if not exists stock_propio (lista text primary key, archivo text, subida timestamptz not null default now(), filas jsonb not null)';
const clave = (s) => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const error = (m) => Object.assign(new Error(m), { validacion: true });

async function guardar({ lista, archivo, filas }) {
    if (!Object.hasOwn(LISTAS, lista)) throw error('Ese tipo de stock no existe.');
    if (!Array.isArray(filas) || filas.length > 30000) throw error('El archivo no tiene el formato esperado.');
    // Cada fila: [SKU, stock en los depósitos, descripción, stock en ML Full]
    const m = new Map();
    filas.forEach(f => {
        if (!Array.isArray(f)) return;
        const k = String(f[0] == null ? '' : f[0]).trim().toUpperCase(), c = Number(f[1]), full = Number(f[3]) || 0;
        if (!clave(k) || k.length > 60 || !Number.isFinite(c)) return;
        const x = m.get(k);
        m.set(k, [k, Math.trunc(c) + (x ? x[1] : 0), String(f[2] == null ? '' : f[2]).slice(0, 160), Math.trunc(full) + (x ? x[3] : 0)]);
    });
    if (!m.size) throw error('El archivo no trae códigos con stock.');
    await db.q(ESQUEMA);
    await db.q(`insert into stock_propio (lista, archivo, subida, filas) values ($1, $2, now(), $3::jsonb)
        on conflict (lista) do update set archivo = excluded.archivo, subida = excluded.subida, filas = excluded.filas`,
        [lista, String(archivo || '').slice(0, 120), JSON.stringify([...m.values()])]);
    return { guardada: m.size, conStock: [...m.values()].filter(x => x[1] > 0).length };
}

async function leer() {
    await db.q(ESQUEMA);
    const l = await db.q('select lista, archivo, subida, filas from stock_propio'), por = new Map(l.map(x => [x.lista, x]));
    const codigos = new Map();
    l.forEach(x => x.filas.forEach(([s, c]) => { const k = clave(s); codigos.set(k, (codigos.get(k) || 0) + c); }));
    return {
        codigos,
        filas: Object.fromEntries(l.map(x => [x.lista, x.filas])),
        listas: Object.entries(LISTAS).map(([id, nombre]) => {
            const x = por.get(id);
            return { id, nombre, archivo: x ? x.archivo : null, subida: x ? x.subida : null, codigos: x ? x.filas.length : 0, conStock: x ? x.filas.filter(f => f[1] > 0).length : 0 };
        })
    };
}

// p: { sku, titulo, cubierta }. Devuelve { stock, origen }: propio (está en un Excel), falta (debería estar
// y no figura) o drop (dropshipping). En los kits se cuentan los que se pueden armar.
function stockDe(p, codigos) {
    const entero = codigos.get(clave(p.sku));
    if (entero != null && p.sku) return { stock: Math.max(0, entero), origen: 'propio' };
    const { codigo, cant } = partirSku(p.sku), suelto = p.sku ? codigos.get(clave(codigo)) : null;
    if (suelto != null) return { stock: Math.max(0, Math.floor(suelto / (cant || 1))), origen: 'propio' };
    return { stock: null, origen: p.cubierta || ES_LUSQTOFF.test(p.titulo || '') ? 'falta' : 'drop' };
}

// Lüsqtoff: por el título o porque el SKU está en su Excel
const esLusqtoff = (p, filas) => { const s = new Set((filas || []).map(f => clave(f[0]))); return p.map(x => ES_LUSQTOFF.test(x.titulo || '') || s.has(clave(x.sku)) || s.has(clave(partirSku(x.sku).codigo))); };

module.exports = { guardar, leer, stockDe, esLusqtoff, LISTAS };
