// Lista de publicaciones sin ventas de una cuenta (?cuenta=ID), para la pantalla "Sin ventas".
// Con ?ver=preguntas atiende la pantalla Preguntas (ver preguntas.js): es la única que acepta POST.
// Con ?ver=calidad, publicidad, stock o competencia responde esas pantallas (van acá porque Vercel admite hasta 12 archivos en api/).
const ml = require('../_lib/ml');
const db = require('../_lib/db');
const cuentas = require('../_lib/cuentas');
const { listar, compactar, REGLAS } = require('../_lib/sinventas');
const calidad = require('../_lib/calidad');
const publicidad = require('../_lib/publicidad');
const competencia = require('../_lib/competencia');
const costos = require('../_lib/costos');
const propio = require('../_lib/stock_propio');
const preguntas = require('../_lib/preguntas');

async function leerBody(req) {
    if (req.body && typeof req.body === 'object') return req.body;
    if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
    const partes = [];
    for await (const c of req) partes.push(Buffer.from(c));
    return JSON.parse(Buffer.concat(partes).toString('utf8') || '{}');
}

// Publicaciones activas para Auditoría stock: cubiertas (auto, camioneta y camión) y Lüsqtoff, con el stock de
// los Excel guardados. "otros" son los SKU activos en otra categoría, para no decir que falta publicar algo que
// ya está. Cada fila: SKU, stock total, título, stock sin Full y lista a la que pertenece.
async function stockAuditoria(uid) {
    const [filas, guardado] = await Promise.all([db.q(`select sku, stock, propio, titulo, categoria = any($2::text[]) as cubierta, actualizada from publicaciones
        where uid = $1 and estado = 'active' and sku is not null order by mla`, [uid, competencia.CUBIERTAS]), propio.leer()]);
    const lusq = propio.esLusqtoff(filas, guardado.filas.lusqtoff);
    filas.forEach((f, i) => { f.lista = f.cubierta ? 'cubiertas' : lusq[i] ? 'lusqtoff' : null; });
    const c = filas.filter(f => f.lista), leido = Math.max(0, ...c.map(f => new Date(f.actualizada).getTime()));
    return { leido: leido ? new Date(leido).toISOString() : null, filas: c.map(f => [f.sku, f.stock, f.titulo, f.propio, f.lista]),
        otros: [...new Set(filas.filter(f => !f.lista).map(f => f.sku))], stockListas: guardado.listas.map(l => ({ ...l, filas: guardado.filas[l.id] || [] })) };
}

module.exports = async (req, res) => {
    if (!db.activa()) return ml.json(res, 200, { activa: false });
    if (new URL(req.url, 'http://x').searchParams.get('ver') === 'preguntas') return preguntas.atender(req, res, leerBody);
    const quien = await ml.sesionFirmada(req);
    if (!quien) return ml.json(res, 401, { activa: true, conectado: false });
    const q = new URL(req.url, 'http://x').searchParams, uid = ml.cuentaDe(req, quien);
    if (!uid) return ml.json(res, 403, { error: 'Esa cuenta no está habilitada.' });
    const VER = { calidad: calidad.listar, publicidad: publicidad.listar, stock: stockAuditoria, competencia: async (c) => { await costos.preparar(); return competencia.listar(c); } };
    const ver = Object.hasOwn(VER, q.get('ver')) ? VER[q.get('ver')] : async (c) => { const s = await propio.leer(); return { reglas: REGLAS, stockListas: s.listas, ...compactar(await listar(c, s.codigos)) }; };
    try {
        await db.asegurarEsquema();
        const lista = await db.q('select uid::text as uid, nick from ml_cuentas order by conectada');
        return ml.json(res, 200, { activa: true, cuenta: uid, cuentas: lista.filter(c => cuentas.permitida(c.uid)),
            ...await ver(uid) });
    } catch (e) {
        console.error('sinventas:', e.message);
        return ml.json(res, 500, { error: 'No se pudo leer la base de datos.' });
    }
};
