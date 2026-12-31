// Lista de publicaciones sin ventas de una cuenta (?cuenta=ID), para la pantalla "Sin ventas".
// Con ?ver=calidad o ?ver=publicidad responde esas pantallas (van acá porque Vercel admite hasta 12 archivos en api/).
const ml = require('../_lib/ml');
const db = require('../_lib/db');
const cuentas = require('../_lib/cuentas');
const { listar, compactar, REGLAS } = require('../_lib/sinventas');
const calidad = require('../_lib/calidad');
const publicidad = require('../_lib/publicidad');

module.exports = async (req, res) => {
    if (!db.activa()) return ml.json(res, 200, { activa: false });
    const quien = ml.sesionFirmada(req);
    if (!quien) return ml.json(res, 401, { activa: true, conectado: false });
    const q = new URL(req.url, 'http://x').searchParams, uid = q.get('cuenta') || String(quien.uid);
    if (!cuentas.permitida(uid)) return ml.json(res, 403, { error: 'Esa cuenta no está habilitada.' });
    try {
        await db.asegurarEsquema();
        const lista = await db.q('select uid::text as uid, nick from ml_cuentas order by conectada');
        return ml.json(res, 200, { activa: true, cuenta: uid, cuentas: lista.filter(c => cuentas.permitida(c.uid)),
            ...(q.get('ver') === 'calidad' ? await calidad.listar(uid) : q.get('ver') === 'publicidad' ? await publicidad.listar(uid) : { reglas: REGLAS, ...compactar(await listar(uid)) }) });
    } catch (e) {
        console.error('sinventas:', e.message);
        return ml.json(res, 500, { error: 'No se pudo leer la base de datos.' });
    }
};
