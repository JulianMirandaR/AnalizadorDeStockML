// Costos de los proveedores: guarda la última lista de cada uno y la cruza con las publicaciones.
// Los descuentos de cada proveedor NO van acá (el repositorio es público): se cargan en la pantalla y quedan en la base.
const db = require('./db');

const IVA = 1.21;
const POCO = 0.1; // menos de esta parte del precio se considera poca ganancia
// Fracción del precio que se va en impuestos retenidos y en cupones que paga el vendedor. Se cambia en la pantalla.
const CARGOS = { impuestos: 0.031, cupones: 0 };
// iva: si al precio de la lista hay que sumarle el IVA. reglas: si necesita descuentos para poder calcular el costo.
const PROVEEDORES = {
    stock: { nombre: 'Stock del sistema', iva: true, reglas: false },
    asicha: { nombre: 'Asicha', iva: false, reglas: false },
    etman: { nombre: 'Etman', iva: true, reglas: true }
};
const ESQUEMA = `create table if not exists listas_costos (
    proveedor text primary key, archivo text, subida timestamptz, filas jsonb, reglas jsonb, cambio jsonb)`;
const preparar = async () => { await db.asegurarEsquema(); await db.q(ESQUEMA); };

const clave = (s) => String(s == null ? '' : s).toUpperCase().replace(/[^A-Z0-9]/g, '');
const palabras = (s) => String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^A-Z0-9]+/).filter(Boolean);
const mediana = (l) => { const o = [...l].sort((a, b) => a - b), m = o.length >> 1; return !o.length ? 0 : o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };

// filas: [código, precio de lista, marca, descripción]
function costoDe(prov, fila, reglas) {
    const p = PROVEEDORES[prov];
    if (p.reglas && !reglas) return null;
    let c = Number(fila[1]);
    if (!(c > 0)) return null;
    if (reglas) {
        reglas.factores.forEach(f => { c *= f; });
        const marca = palabras(fila[2]);
        if (reglas.marcas.some(m => marca.includes(palabras(m)[0]))) c *= reglas.extra;
    }
    return Math.round(c * (p.iva ? IVA : 1) * 100) / 100;
}

// Unidades que se venden juntas: del SKU (kitx4-29104, FRI84764-x2) o del título (Kit 2 Discos, Bujía X10)
function unidadesTitulo(t) {
    t = String(t || '').toLowerCase();
    let m = t.match(/\b(?:kit|juego|set|pack|combo)\s*(?:de\s*)?x?\s*(\d{1,2})\b(?!\s*(?:pzas|piezas|pz|mm|cm|en))/);
    if (!m && !/\bbmw\b/.test(t)) m = t.match(/\bx\s?(2|4|6|8|10|12)\b(?!\s*(?:pzas|piezas|pz|mm|cm|l\b|lt|litros|\d))/);
    if (!m) m = t.match(/^(\d{1,2})\s+(?:buj|disc|amort|neum|cubie|past|tacos|resor|espir)/) || t.match(/\b(\d{1,2})\s*(?:u|un|unidades)\s*$/);
    if (!m && /^par\b/.test(t)) return 2;
    const n = m ? Number(m[1]) : 1;
    return n >= 2 && n <= 12 ? n : 1;
}
function partirSku(sku) {
    let s = String(sku || '').trim(), cant = 0, m;
    if ((m = s.match(/^kitx(\d{1,2})-(.+)$/i))) { cant = Number(m[1]); s = m[2]; }
    if ((m = s.match(/^(.+)-x(\d{1,2})$/i))) { cant = Number(m[2]); s = m[1]; }
    return { codigo: s.replace(/^cba-/i, ''), cant };
}

function indice(filas) {
    const m = new Map();
    filas.forEach(f => { const k = clave(f[0]); if (k) m.has(k) ? m.get(k).push(f) : m.set(k, [f]); });
    return m;
}

// Devuelve por publicación: { prov, fila, unidad, cant, costo } o { falta: motivo }
function cruzar(pubs, listas) {
    const ind = {}, reglas = {};
    listas.forEach(l => { if (l.filas) ind[l.proveedor] = indice(l.filas); reglas[l.proveedor] = l.reglas; });
    // El número inicial del SKU indica la marca de Etman (756-… = Fras-le). Se aprende de los códigos que no se repiten.
    const conPrefijo = (s) => String(s).match(/^(\d{1,3})-(.+)$/), votos = {};
    if (ind.etman) pubs.forEach(p => {
        const m = conPrefijo(partirSku(p.sku).codigo), r = m && ind.etman.get(clave(m[2]));
        if (!r || new Set(r.map(f => f[2])).size > 1) return;
        const v = votos[m[1]] = votos[m[1]] || {}; v[r[0][2]] = (v[r[0][2]] || 0) + 1;
    });
    // Con código repetido entre marcas se usa la del prefijo; si ni así queda claro, no se adivina
    const elegir = (r, prefijo) => {
        const marcas = new Set(r.map(f => f[2]));
        if (marcas.size > 1) {
            const v = Object.entries(votos[prefijo] || {}).filter(([m]) => marcas.has(m)).sort((a, b) => b[1] - a[1]);
            if (!v.length || (v[1] && v[1][1] * 4 > v[0][1])) return null;
            r = r.filter(f => f[2] === v[0][0]);
        }
        return Math.max(...r.map(f => f[1])) > Math.min(...r.map(f => f[1])) * 1.01 ? null : r[0];
    };
    const buscar = (codigo) => {
        const k = clave(codigo), uno = (prov) => { const r = ind[prov] && ind[prov].get(k); return r && r.find(f => f[1] > 0); };
        for (const prov of ['stock', 'asicha']) { const fila = uno(prov); if (fila) return { prov, fila }; }
        if (!ind.etman) return { falta: 'Sin lista' };
        const m = conPrefijo(codigo), r = (m && ind.etman.get(clave(m[2]))) || (/[a-z]/i.test(codigo) && k.length > 4 && ind.etman.get(k));
        if (!r) return { falta: 'Sin lista' };
        const fila = elegir(r, m && m[1]);
        return fila ? { prov: 'etman', fila } : { falta: 'Código repetido' };
    };
    return pubs.map(p => {
        if (!p.sku) return { falta: 'Sin SKU' };
        const s = partirSku(p.sku), partes = s.codigo.split('@').filter(q => clave(q));
        if (!partes.length) return { falta: 'Sin SKU' };
        const r = partes.map(buscar), mal = r.find(x => x.falta);
        if (mal) return { falta: mal.falta };
        const unidades = r.map(x => costoDe(x.prov, x.fila, reglas[x.prov]));
        if (unidades.includes(null)) return { falta: 'Faltan los descuentos' };
        const suma = unidades.reduce((a, b) => a + b, 0);
        // Si la lista ya vende el juego armado, o el SKU detalla cada pieza, el título no multiplica
        const armado = partes.length > 1 || /^\s*(juego|kit|set|par)\b/i.test(r[0].fila[3] || '');
        const cant = s.cant || (armado ? 1 : unidadesTitulo(p.titulo));
        return { prov: r[0].prov, detalle: r[0].fila[3] || '', unidad: Math.round(suma), cant, costo: Math.round(suma * cant) };
    });
}

// Una diferencia enorme casi siempre es un código o una cantidad mal emparejados, no una ganancia o pérdida real
// Lo que queda de una venta de una unidad, con IVA incluido (igual que el costo y el precio)
function ganancia(p, costo, cargos) {
    if (!(p.precio > 0) || costo == null || p.comision == null || p.envio == null) return null;
    const parte = p.comision + (p.cuotas || 0) + cargos.impuestos + cargos.cupones, fijo = (p.cargoFijo || 0) + p.envio;
    return { cargos: Math.round(p.precio * parte + fijo), queda: Math.round(p.precio * (1 - parte) - fijo - costo), minimo: parte < 0.95 ? Math.ceil((costo + fijo) / (1 - parte)) : null };
}
function grupoDe(precio, x, g) {
    if (x.falta) return 'sin';
    if (!(precio > 0)) return 'sin';
    if (precio < x.costo / 3 || precio > x.costo * 6) return 'dudoso';
    if (precio < x.costo) return 'pierde';
    if (!g) return 'medir';
    return g.queda < 0 ? 'pierde' : g.queda < precio * POCO ? 'poco' : 'bien';
}

const invalido = (m) => Object.assign(new Error(m), { validacion: true });
function validarReglas(r) {
    const factor = (x) => typeof x === 'number' && x > 0 && x <= 2;
    if (!r || !Array.isArray(r.factores) || !r.factores.length || r.factores.length > 10 || !r.factores.every(factor)) throw invalido('Los descuentos tienen que ser números como 0,9');
    if (!factor(r.extra) || !Array.isArray(r.marcas) || r.marcas.length > 50) throw invalido('El descuento por marca no es válido');
    return { factores: r.factores, extra: r.extra, marcas: r.marcas.map(m => String(m).trim().slice(0, 40)).filter(m => palabras(m).length) };
}
function validarFilas(filas) {
    if (!Array.isArray(filas) || !filas.length || filas.length > 200000) throw invalido('El archivo no tiene productos');
    return filas.filter(Array.isArray).map(f => [String(f[0]).trim().slice(0, 60), Number(f[1]) || 0, String(f[2] || '').slice(0, 40), String(f[3] || '').slice(0, 90)]).filter(f => f[0]);
}
function validarCargos(c) {
    const parte = (x) => typeof x === 'number' && x >= 0 && x <= 0.5;
    if (!c || !parte(c.impuestos) || !parte(c.cupones)) throw invalido('Los porcentajes tienen que estar entre 0 y 50');
    return { impuestos: c.impuestos, cupones: c.cupones };
}
// Qué cambió contra la lista anterior
function comparar(antes, ahora) {
    if (!antes) return null;
    const k = (f) => clave(f[0]) + '|' + f[2], v = new Map(antes.map(f => [k(f), f[1]])), r = [];
    ahora.forEach(f => { const a = v.get(k(f)); if (a > 0 && f[1] > 0) r.push(f[1] / a); });
    const suben = r.filter(x => x > 1.001), bajan = r.filter(x => x < 0.999);
    return { antes: antes.length, comunes: r.length, suben: suben.length, bajan: bajan.length, subeMediana: suben.length ? mediana(suben) - 1 : 0, bajaMediana: bajan.length ? 1 - mediana(bajan) : 0 };
}

async function guardarLista(prov, archivo, crudas, confirmar) {
    const filas = validarFilas(crudas);
    const previa = (await db.q('select filas from listas_costos where proveedor = $1', [prov]))[0];
    const cambio = comparar(previa && previa.filas, filas);
    if (cambio && !confirmar) {
        const raro = filas.length < cambio.antes * 0.6 ? `Este archivo trae ${filas.length} productos y el anterior tenía ${cambio.antes}.`
            : cambio.comunes < cambio.antes * 0.5 ? 'Más de la mitad de los códigos anteriores no están en este archivo.'
            : cambio.subeMediana > 0.4 && cambio.suben > cambio.comunes / 2 ? `La mayoría de los precios sube ${Math.round(cambio.subeMediana * 100)}%.`
            : cambio.bajaMediana > 0.3 && cambio.bajan > cambio.comunes / 2 ? `La mayoría de los precios baja ${Math.round(cambio.bajaMediana * 100)}%.` : '';
        if (raro) return { confirmar: raro };
    }
    await db.q(`insert into listas_costos (proveedor, archivo, subida, filas, cambio) values ($1, $2, now(), $3::jsonb, $4::jsonb)
        on conflict (proveedor) do update set archivo = excluded.archivo, subida = excluded.subida, filas = excluded.filas, cambio = excluded.cambio`,
        [prov, String(archivo || '').slice(0, 120), JSON.stringify(filas), JSON.stringify(cambio)]);
    return { guardada: filas.length, cambio };
}
const guardarReglas = async (prov, reglas) => db.q(`insert into listas_costos (proveedor, reglas) values ($1, $2::jsonb)
    on conflict (proveedor) do update set reglas = excluded.reglas`, [prov, JSON.stringify(validarReglas(reglas))]);

const guardarCargos = async (c) => db.q(`insert into listas_costos (proveedor, reglas) values ('cargos', $1::jsonb)
    on conflict (proveedor) do update set reglas = excluded.reglas`, [JSON.stringify(validarCargos(c))]);

const CAMPOS = ['mla', 'sku', 'titulo', 'precio', 'stock', 'grupo', 'prov', 'unidad', 'cant', 'costo', 'falta', 'detalle', 'comision', 'cuotas', 'envio', 'cargos', 'queda', 'minimo'];
async function listar(uid) {
    const [listas, pubs] = await Promise.all([
        db.q('select proveedor, archivo, subida, filas, reglas, cambio from listas_costos'),
        db.q(`select mla, sku, titulo, precio::float as precio, coalesce(stock, 0) as stock, comision::float as comision, cuotas::float as cuotas, cargo_fijo::float as "cargoFijo", envio::float as envio from publicaciones where uid = $1 and estado = 'active' order by mla`, [uid])
    ]);
    const cargos = { ...CARGOS, ...(listas.find(l => l.proveedor === 'cargos') || {}).reglas };
    const r = cruzar(pubs, listas), g = pubs.map((p, i) => ganancia(p, r[i].costo, cargos));
    return {
        cargos, poco: POCO,
        listas: Object.entries(PROVEEDORES).map(([id, p]) => {
            const l = listas.find(x => x.proveedor === id) || {};
            return { id, nombre: p.nombre, conReglas: p.reglas, reglas: l.reglas || null, archivo: l.archivo || null, subida: l.subida || null, productos: (l.filas || []).length, cambio: l.cambio || null, usadas: r.filter(x => x.prov === id).length };
        }),
        campos: CAMPOS,
        filas: pubs.map((p, i) => { const x = { ...p, ...r[i], ...g[i], grupo: grupoDe(p.precio, r[i], g[i]) }; return CAMPOS.map(c => x[c] == null ? null : x[c]); })
    };
}

module.exports = { PROVEEDORES, CARGOS, ganancia, guardarCargos, preparar, costoDe, unidadesTitulo, partirSku, cruzar, grupoDe, guardarLista, guardarReglas, listar };
