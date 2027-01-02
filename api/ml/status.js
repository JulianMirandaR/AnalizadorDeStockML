// Estado de la conexión con Mercado Libre (para mostrar en la página).
// Además de mirar la cookie, se verifica con ML que el token siga vigente: si la
// autorización fue revocada (por ejemplo desde "Administrar permisos"), se borra la sesión.
// POST { accion: 'crear' | 'quitar' | 'canjear', codigo }: entrar desde otro navegador con un código (ver accesos.js).
const ml = require('../_lib/ml');
const db = require('../_lib/db');
const accesos = require('../_lib/accesos');

async function leerBody(req) {
    if (req.body && typeof req.body === 'object') return req.body;
    if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
    const partes = [];
    for await (const c of req) { partes.push(c); if (partes.length > 50) throw new Error('largo'); }
    return JSON.parse(Buffer.concat(partes.map(c => Buffer.from(c))).toString('utf8') || '{}');
}
async function otroNavegador(req, res) {
    if (!db.activa()) return ml.json(res, 400, { error: 'No está disponible.' });
    let d;
    try { d = await leerBody(req); } catch (e) { return ml.json(res, 400, { error: 'No se entendió el pedido.' }); }
    try {
        if (d.accion === 'canjear') {
            const a = await accesos.canjear(d.codigo, req.headers['user-agent']);
            if (!a) return ml.json(res, 400, { error: 'Ese código no sirve: está mal escrito, ya se usó o venció. Creá uno nuevo.' });
            ml.guardarSesionFirmada(req, res, a.uid, a.id);
            return ml.json(res, 200, { ok: true });
        }
        // Solo maneja los accesos quien se conectó con Mercado Libre, no quien entró con un código
        const s = await ml.sesionFirmada(req);
        if (!s) return ml.json(res, 401, { error: 'Conectá Mercado Libre para continuar.' });
        if (s.acceso) return ml.json(res, 403, { error: 'Hacelo desde el navegador que tiene la cuenta principal.' });
        if (d.accion === 'crear') return ml.json(res, 200, { ...await accesos.crear(s.uid), navegadores: await accesos.listar(s.uid) });
        if (d.accion === 'quitar') return ml.json(res, 200, { quitados: await accesos.quitar(s.uid) });
        return ml.json(res, 400, { error: 'No se entendió el pedido.' });
    } catch (e) {
        console.error('accesos:', e.message);
        return ml.json(res, 500, { error: 'No se pudo usar la base de datos. Probá de nuevo.' });
    }
}

module.exports = async (req, res) => {
    if (req.method === 'POST') return otroNavegador(req, res);
    const s = await ml.sesionValida(req, res);
    if (s) {
        const yo = await ml.mlGet('/users/me', s.at).catch(() => ({ ok: false, status: 0 }));
        if (yo.ok || (yo.status !== 401 && yo.status !== 403)) {
            return ml.json(res, 200, { conectado: true, nickname: s.nick || '', userId: s.uid, conCodigo: db.activa() && !!(await ml.sesionFirmada(req) || {}).acceso });
        }
        // Con base de datos la sesión es de toda la app: si se revoca una cuenta, la otra tiene que seguir andando
        if (!db.activa()) ml.borrarSesion(req, res);
    }
    return ml.json(res, 200, { conectado: false, configurado: ml.configurado(), redirectUri: ml.redirectUri(req) });
};
