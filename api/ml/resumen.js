// Cuentas de la app y, de la elegida, el estado de la actualización diaria y su resumen (para la pantalla de Inicio).
// Solo responde datos a quien inició sesión con una cuenta de ML habilitada (ML_CUENTAS).
const ml = require('../_lib/ml');
const db = require('../_lib/db');
const cuentas = require('../_lib/cuentas');

module.exports = async (req, res) => {
    if (!db.activa()) return ml.json(res, 200, { activa: false });
    const quien = await ml.sesionFirmada(req);
    if (!quien) return ml.json(res, 401, { activa: true, conectado: false });
    try {
        await db.asegurarEsquema();
        // Si la elegida ya no está habilitada se vuelve a la de la sesión: la página lo ve y se recarga
        const elegida = ml.cuentaDe(req, quien) || String(quien.uid), salida = [];
        for (const uid of cuentas.permitidas()) {
            const [cuenta] = await db.q('select nick from ml_cuentas where uid = $1', [uid]), base = { uid, nick: (cuenta && cuenta.nick) || '', conectada: !!cuenta };
            if (uid !== elegida) { salida.push(base); continue; }
            const [[corrida], [resumen]] = await Promise.all([
                db.q('select inicio, fin, estado, detalle from corridas where uid = $1 order by id desc limit 1', [uid]),
                db.q('select dia::text as dia, datos from resumenes where uid = $1 order by dia desc limit 1', [uid])
            ]);
            salida.push({ ...base, corrida: corrida || null, resumen: resumen || null });
        }
        return ml.json(res, 200, { activa: true, conectado: true, cuenta: elegida, cuentas: salida });
    } catch (e) {
        console.error('resumen:', e.message);
        return ml.json(res, 500, { activa: true, error: 'No se pudo leer la base de datos.' });
    }
};
