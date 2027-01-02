// Base de datos (Postgres en Neon). Se activa cuando existen DATABASE_URL y CLAVE_APP; sin ellas
// la app sigue funcionando como antes, con la sesión de ML en la cookie del navegador.
const crypto = require('crypto');

const activa = () => !!(process.env.DATABASE_URL && process.env.CLAVE_APP);

let consulta = null;
// Las pruebas reemplazan la conexión por una base en memoria.
const usarConexion = (fn) => { consulta = fn; esquemaListo = null; };
async function q(texto, valores = []) {
    if (!consulta) {
        const { neon } = require('@neondatabase/serverless');
        const sql = neon(process.env.DATABASE_URL);
        consulta = (t, v) => sql.query(t, v);
    }
    return consulta(texto, valores);
}

const ESQUEMA = [
    // Conexión permanente de cada cuenta (tokens cifrados)
    `create table if not exists ml_cuentas (
        uid bigint primary key, nick text, at text not null, rt text not null, vence timestamptz not null,
        renovando_hasta timestamptz, conectada timestamptz not null default now())`,
    `create table if not exists corridas (
        id bigserial primary key, uid bigint not null, inicio timestamptz not null default now(), fin timestamptz,
        estado text not null default 'en_curso', detalle jsonb not null default '{}')`,
    `create table if not exists publicaciones (
        mla text primary key, uid bigint not null, sku text, titulo text, precio numeric, precio_lista numeric,
        stock int, estado text, tipo text, catalogo text, fotos int, tiene_video boolean, salud numeric,
        etiquetas text[] not null default '{}', creada timestamptz, link text,
        visitas30 int, visitas_fecha timestamptz, actualizada timestamptz not null)`,
    `create index if not exists publicaciones_uid on publicaciones (uid, estado)`,
    // Lo que cobra ML en cada publicación: comisión y cuotas (fracción del precio), cargo fijo y envío
    `alter table publicaciones add column if not exists categoria text, add column if not exists envio_gratis boolean,
        add column if not exists comision numeric, add column if not exists cuotas numeric, add column if not exists cargo_fijo numeric,
        add column if not exists envio numeric, add column if not exists envio_fecha timestamptz`,
    // Stock en depósitos propios, sin contar lo que está en Full (stock es el total). null: no se pudo separar
    `alter table publicaciones add column if not exists propio int`,
    // Puntaje de calidad de ML (0 a 100) y reglas pendientes
    `alter table publicaciones add column if not exists calidad int, add column if not exists mejoras text[], add column if not exists calidad_fecha timestamptz`,
    // Precios de otros vendedores para la misma cubierta (ver competencia.js)
    `alter table publicaciones add column if not exists competencia jsonb, add column if not exists competencia_fecha timestamptz`,
    // Product Ads: últimos 30 días de cada cuenta (se reemplaza en cada revisión)
    `create table if not exists publicidad (uid bigint primary key, fecha timestamptz not null default now(), desde date, hasta date, campanas jsonb not null, anuncios jsonb not null)`,
    // Solo se guarda una fila cuando algo cambió: así la base no crece 9.000 filas por día
    `create table if not exists cambios (
        id bigserial primary key, fecha timestamptz not null default now(), uid bigint not null, mla text not null,
        campo text not null, antes text, despues text)`,
    `create index if not exists cambios_uid_fecha on cambios (uid, fecha)`,
    // Ventas sin ningún dato del comprador
    `create table if not exists ventas (
        orden bigint not null, mla text not null, variante bigint not null default 0, uid bigint not null, fecha timestamptz not null,
        estado text, sku text, unidades int, precio numeric, comision numeric, primary key (orden, mla, variante))`,
    `create index if not exists ventas_mla_fecha on ventas (mla, fecha)`,
    `create table if not exists resumenes (
        uid bigint not null, dia date not null, datos jsonb not null, primary key (uid, dia))`
];
let esquemaListo = null;
function asegurarEsquema() {
    if (!esquemaListo) {
        esquemaListo = (async () => { for (const s of ESQUEMA) await q(s); })();
        esquemaListo.catch(() => { esquemaListo = null; });
    }
    return esquemaListo;
}

// ---------- cifrado y firma (claves separadas, derivadas de CLAVE_APP) ----------
function clave(uso) {
    const base = (process.env.CLAVE_APP || '').trim(); // al pegarla puede colarse un salto de línea
    if (base.length < 32) throw new Error('CLAVE_APP tiene que tener al menos 32 caracteres');
    return crypto.createHmac('sha256', base).update(uso).digest();
}
function cifrar(texto) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', clave('tokens'), iv);
    const datos = Buffer.concat([c.update(String(texto), 'utf8'), c.final()]);
    return Buffer.concat([iv, c.getAuthTag(), datos]).toString('base64');
}
function descifrar(b64) {
    const b = Buffer.from(b64, 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', clave('tokens'), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}
const hmac = (txt) => crypto.createHmac('sha256', clave('sesion')).update(txt).digest('base64url');
function firmar(obj) {
    const cuerpo = Buffer.from(JSON.stringify(obj)).toString('base64url');
    return `${cuerpo}.${hmac(cuerpo)}`;
}
function verificar(valor) {
    const [cuerpo, firma] = String(valor || '').split('.');
    if (!cuerpo || !firma) return null;
    const a = Buffer.from(firma), b = Buffer.from(hmac(cuerpo));
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
        const o = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8'));
        return o.hasta > Date.now() ? o : null;
    } catch (e) { return null; }
}

module.exports = { activa, q, usarConexion, asegurarEsquema, cifrar, descifrar, firmar, verificar };
