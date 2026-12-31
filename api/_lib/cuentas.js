// Conexión permanente de las cuentas de ML, guardada en la base. La comparten la página y la tarea
// diaria: ML solo acepta el último refresh token, así que no puede haber dos copias.
const db = require('./db');

// Solo estas cuentas (IDs de usuario de ML separados por coma) pueden conectarse y ver los datos.
const permitidas = () => String(process.env.ML_CUENTAS || '').split(',').map(x => x.trim()).filter(Boolean);
const permitida = (uid) => permitidas().includes(String(uid));

async function guardar(t, nick) {
    await db.asegurarEsquema();
    await db.q(`insert into ml_cuentas (uid, nick, at, rt, vence) values ($1, $2, $3, $4, $5)
        on conflict (uid) do update set nick = coalesce(nullif(excluded.nick, ''), ml_cuentas.nick), at = excluded.at,
            rt = excluded.rt, vence = excluded.vence, renovando_hasta = null, conectada = now()`,
        [t.user_id, nick || '', db.cifrar(t.access_token), db.cifrar(t.refresh_token), new Date(Date.now() + (t.expires_in || 21600) * 1000).toISOString()]);
}

const leer = async (uid) => (await db.q('select * from ml_cuentas where uid = $1', [uid]))[0] || null;
const vigente = (c) => new Date(c.vence).getTime() > Date.now() + 120000;
const aSesion = (c) => ({ uid: Number(c.uid), nick: c.nick || '', at: db.descifrar(c.at) });

// Token vigente de una cuenta. Si venció, lo renueva un solo proceso a la vez y los demás esperan.
async function sesionDe(uid, pedirToken, espera = 1000) {
    for (let intento = 0; intento < 15; intento++) {
        const c = await leer(uid);
        if (!c) return null;
        if (vigente(c)) return aSesion(c);
        const turno = (await db.q(`update ml_cuentas set renovando_hasta = now() + interval '30 seconds'
            where uid = $1 and rt = $2 and (renovando_hasta is null or renovando_hasta < now()) returning rt`, [uid, c.rt]))[0];
        if (turno) {
            try {
                const t = await pedirToken({ grant_type: 'refresh_token', refresh_token: db.descifrar(turno.rt) });
                await db.q('update ml_cuentas set at = $2, rt = $3, vence = $4, renovando_hasta = null where uid = $1',
                    [uid, db.cifrar(t.access_token), db.cifrar(t.refresh_token), new Date(Date.now() + (t.expires_in || 21600) * 1000).toISOString()]);
                return { uid: Number(uid), nick: c.nick || '', at: t.access_token };
            } catch (e) {
                await db.q('update ml_cuentas set renovando_hasta = null where uid = $1', [uid]);
                throw e;
            }
        }
        await new Promise(r => setTimeout(r, espera));
    }
    throw new Error('No se pudo renovar la conexión con Mercado Libre a tiempo');
}

// Para la tarea diaria: si el token venció, le pide a la página que lo renueve y lo lee de la base.
async function sesionPorPagina(uid, pagina, espera = 3000) {
    let motivo = '';
    for (let intento = 0; intento < 4; intento++) {
        const c = await leer(uid);
        if (!c) return null;
        if (vigente(c)) return aSesion(c);
        if (intento) await new Promise(r => setTimeout(r, espera * intento));
        const r = await fetch(`${pagina}/api/ml/renovar`, {
            method: 'POST', headers: { Authorization: 'Bearer ' + db.firmar({ renovar: String(uid), hasta: Date.now() + 120000 }) }
        }).catch(() => ({ status: 0 }));
        if (r.status === 401) throw new Error('La página rechazó el pedido: CLAVE_APP tiene que ser la misma en Vercel y en GitHub, y la cuenta tiene que estar en ML_CUENTAS');
        motivo = r.status;
    }
    const c = await leer(uid);
    if (c && vigente(c)) return aSesion(c);
    throw new Error(`La página no pudo renovar la conexión con Mercado Libre (respuesta ${motivo})`);
}

module.exports = { permitidas, permitida, guardar, leer, sesionDe, sesionPorPagina };
