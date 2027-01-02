// Estado de la actualización diaria y resumen de cada cuenta, para la pantalla de Inicio.
// Solo responde datos a quien inició sesión con una cuenta de ML habilitada (ML_CUENTAS).
const ml = require('../_lib/ml');
const db = require('../_lib/db');
const cuentas = require('../_lib/cuentas');

module.exports = async (req, res) => {
    if (!db.activa()) return ml.json(res, 200, { activa: false });
    if (!await ml.sesionFirmada(req)) return ml.json(res, 401, { activa: true, conectado: false });
    try {
        await db.asegurarEsquema();
        const salida = [];
        for (const uid of cuentas.permitidas()) {
            const [[cuenta], [corrida], [resumen]] = await Promise.all([
                db.q('select nick from ml_cuentas where uid = $1', [uid]),
                db.q('select inicio, fin, estado, detalle from corridas where uid = $1 order by id desc limit 1', [uid]),
                db.q('select dia::text as dia, datos from resumenes where uid = $1 order by dia desc limit 1', [uid])
            ]);
            salida.push({ uid, nick: (cuenta && cuenta.nick) || '', conectada: !!cuenta, corrida: corrida || null, resumen: resumen || null });
        }
        return ml.json(res, 200, { activa: true, conectado: true, cuentas: salida });
    } catch (e) {
        console.error('resumen:', e.message);
        return ml.json(res, 500, { activa: true, error: 'No se pudo leer la base de datos.' });
    }
};
