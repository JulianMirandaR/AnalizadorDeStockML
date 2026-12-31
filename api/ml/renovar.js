// La tarea diaria (GitHub) pide acá renovar la conexión de una cuenta: así la clave secreta de la app
// de Mercado Libre queda solo en Vercel. El token nuevo se guarda cifrado en la base; nunca se devuelve.
const ml = require('../_lib/ml');
const db = require('../_lib/db');
const cuentas = require('../_lib/cuentas');

module.exports = async (req, res) => {
    if (req.method !== 'POST') return ml.json(res, 405, { error: 'Método no permitido' });
    if (!db.activa() || !ml.configurado()) return ml.json(res, 503, { error: 'La página no está configurada' });
    const permiso = db.verificar(String(req.headers.authorization || '').replace(/^Bearer /, ''));
    if (!permiso || !permiso.renovar || !cuentas.permitida(permiso.renovar)) return ml.json(res, 401, { error: 'Sin permiso' });
    try {
        const s = await cuentas.sesionDe(permiso.renovar, ml.pedirToken);
        return ml.json(res, s ? 200 : 404, { ok: !!s });
    } catch (e) {
        console.error('renovar:', e.status || '', e.message);
        return ml.json(res, 502, { error: 'Mercado Libre no renovó la conexión' });
    }
};
