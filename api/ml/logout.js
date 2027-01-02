// Desconecta Mercado Libre (borra la cookie con los tokens).
const ml = require('../_lib/ml');
const db = require('../_lib/db');
const accesos = require('../_lib/accesos');

module.exports = async (req, res) => {
    const s = db.activa() && await ml.sesionFirmada(req).catch(() => null);
    if (s && s.acceso) await accesos.salir(s.acceso).catch(() => {});
    ml.borrarSesion(req, res);
    ml.json(res, 200, { ok: true });
};
