// Listas de costos de los proveedores, para la pantalla "Costos".
// GET ?cuenta=ID: publicaciones con su costo.  POST (JSON comprimido con gzip): { proveedor, archivo, filas, confirmar } { proveedor, reglas }, { cargos }, { correccion } o { stockPropio: { lista, archivo, filas } }.
// GET ?precio=MLA&margen=0.3[&costo=N]: precio para ganar ese margen.  POST { precio: { mla, margen, costo, visto } }: lo aplica en ML.
const zlib = require('zlib');
const ml = require('../_lib/ml');
const db = require('../_lib/db');
const cuentas = require('../_lib/cuentas');
const costos = require('../_lib/costos');
const precio = require('../_lib/precio');
const propio = require('../_lib/stock_propio');

async function leerCuerpo(req) {
    let b = req.body;
    if (!Buffer.isBuffer(b)) {
        const partes = [];
        for await (const c of req) partes.push(c);
        b = Buffer.concat(partes);
    }
    return JSON.parse(zlib.gunzipSync(b, { maxOutputLength: 40e6 }).toString('utf8'));
}

module.exports = async (req, res) => {
    if (!db.activa()) return ml.json(res, 200, { activa: false });
    const quien = await ml.sesionFirmada(req);
    if (!quien) return ml.json(res, 401, { activa: true, conectado: false, error: 'Conectá Mercado Libre para continuar.' });
    if (!cuentas.permitida(quien.uid)) return ml.json(res, 403, { error: 'Esa cuenta no está habilitada.' });
    const fallo = (e) => { if (!e.validacion) throw e; return ml.json(res, e.estado || 400, { error: e.message }); };
    try {
        if (req.method === 'POST') {
            let d;
            try { d = await leerCuerpo(req); } catch (e) { return ml.json(res, 400, { error: 'No se pudo leer el archivo enviado.' }); }
            if (d.precio) { try { return ml.json(res, 200, await precio.aplicar(d.precio)); } catch (e) { return fallo(e); } }
            if (d.stockPropio) { try { return ml.json(res, 200, await propio.guardar(d.stockPropio)); } catch (e) { return fallo(e); } }
            if (!d.cargos && !d.correccion && !Object.hasOwn(costos.PROVEEDORES, d.proveedor)) return ml.json(res, 400, { error: 'Ese proveedor no existe.' });
            await costos.preparar();
            try {
                if (d.cargos) { await costos.guardarCargos(d.cargos); return ml.json(res, 200, { guardada: true }); }
                if (d.correccion) { await costos.guardarCorreccion(d.correccion); return ml.json(res, 200, { guardada: true }); }
                if (d.reglas) { await costos.guardarReglas(d.proveedor, d.reglas); return ml.json(res, 200, { guardada: true }); }
                return ml.json(res, 200, await costos.guardarLista(d.proveedor, d.archivo, d.filas, d.confirmar === true));
            } catch (e) {
                if (e.validacion) return ml.json(res, 400, { error: e.message });
                throw e;
            }
        }
        const q = new URL(req.url, 'http://x').searchParams;
        if (q.get('precio')) { try { return ml.json(res, 200, await precio.calcular(q.get('precio'), Number(q.get('margen') || NaN), q.get('costo') ? Number(q.get('costo')) : null)); } catch (e) { return fallo(e); } }
        const uid = q.get('cuenta') || String(quien.uid);
        if (!cuentas.permitida(uid)) return ml.json(res, 403, { error: 'Esa cuenta no está habilitada.' });
        await costos.preparar();
        const lista = await db.q('select uid::text as uid, nick from ml_cuentas order by conectada');
        return ml.json(res, 200, { activa: true, cuenta: uid, cuentas: lista.filter(c => cuentas.permitida(c.uid)), ...await costos.listar(uid) });
    } catch (e) {
        console.error('listas:', e.message);
        return ml.json(res, 500, { error: 'No se pudo usar la base de datos.' });
    }
};
