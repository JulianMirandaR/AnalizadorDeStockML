// Stock de los depósitos propios, cargado por Excel desde "Sin ventas". Hay una lista por tipo de producto.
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
    const m = new Map();
    filas.forEach(f => {
        const k = Array.isArray(f) ? clave(f[0]) : '', c = Number(Array.isArray(f) ? f[1] : NaN);
        if (k && k.length <= 60 && Number.isFinite(c)) m.set(k, (m.get(k) || 0) + Math.trunc(c));
    });
    if (!m.size) throw error('El archivo no trae códigos con stock.');
    await db.q(ESQUEMA);
    await db.q(`insert into stock_propio (lista, archivo, subida, filas) values ($1, $2, now(), $3::jsonb)
        on conflict (lista) do update set archivo = excluded.archivo, subida = excluded.subida, filas = excluded.filas`,
        [lista, String(archivo || '').slice(0, 120), JSON.stringify([...m])]);
    return { guardada: m.size, conStock: [...m.values()].filter(x => x > 0).length };
}

async function leer() {
    await db.q(ESQUEMA);
    const l = await db.q('select lista, archivo, subida, filas from stock_propio'), por = new Map(l.map(x => [x.lista, x]));
    const codigos = new Map(l.flatMap(x => x.filas));
    return {
        codigos,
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

module.exports = { guardar, leer, stockDe, LISTAS };
