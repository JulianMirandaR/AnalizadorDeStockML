// Helpers compartidos para hablar con la API de Mercado Libre desde las funciones de Vercel.
// Sin base de datos, la sesión (tokens de ML) se guarda en una cookie httpOnly del navegador.
// Con base de datos (ver db.js), los tokens viven cifrados en la base y la cookie solo dice, firmada,
// qué cuenta inició sesión. En los dos casos el token nunca queda expuesto al JavaScript de la página.
const crypto = require('crypto');
const db = require('./db');
const cuentas = require('./cuentas');
const accesos = require('./accesos');

const API = 'https://api.mercadolibre.com';
const AUTH_URL = 'https://auth.mercadolibre.com.ar/authorization';
const COOKIE = 'ml_auth';
const STATE_COOKIE = 'ml_state';
const MAX_AGE = 180 * 24 * 3600; // el refresh token de ML dura 6 meses

const CLIENT_ID = () => process.env.ML_CLIENT_ID;
const CLIENT_SECRET = () => process.env.ML_CLIENT_SECRET;
const configurado = () => !!(CLIENT_ID() && CLIENT_SECRET());

function baseUrl(req) {
    const proto = (req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    return `${proto}://${host}`;
}
const redirectUri = (req) => process.env.ML_REDIRECT_URI || `${baseUrl(req)}/api/ml/callback`;

function leerCookies(req) {
    const out = {};
    String(req.headers.cookie || '').split(';').forEach(par => {
        const i = par.indexOf('=');
        if (i > 0) out[par.slice(0, i).trim()] = decodeURIComponent(par.slice(i + 1).trim());
    });
    return out;
}
const segura = (req) => baseUrl(req).startsWith('https') ? '; Secure' : '';
function cookie(req, nombre, valor, maxAge) {
    return `${nombre}=${encodeURIComponent(valor)}; Path=/api/ml; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${segura(req)}`;
}
function agregarCookie(res, valor) {
    const prev = res.getHeader('Set-Cookie');
    res.setHeader('Set-Cookie', [].concat(prev || [], valor));
}

function leerSesion(req) {
    const raw = leerCookies(req)[COOKIE];
    if (!raw) return null;
    try { return JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')); } catch (e) { return null; }
}
function guardarSesion(req, res, s) {
    agregarCookie(res, cookie(req, COOKIE, Buffer.from(JSON.stringify(s)).toString('base64url'), MAX_AGE));
}
// Con base de datos: qué cuenta (permitida) inició sesión en este navegador.
// Los que entraron con un código llevan "acceso", que se puede quitar (ver accesos.js).
async function sesionFirmada(req) {
    const s = db.verificar(leerCookies(req)[COOKIE]);
    if (!s || !cuentas.permitida(s.uid)) return null;
    return !s.acceso || await accesos.vigente(s.acceso, s.uid) ? s : null;
}
// Con qué cuenta trabaja este pedido: la elegida en el selector (cada pedido la manda en X-Cuenta) o, si no dice,
// la que inició sesión. Devuelve null si no está habilitada: nunca se pasa en silencio a otra.
function cuentaDe(req, quien) {
    const uid = new URL(req.url || '/', 'http://x').searchParams.get('cuenta') || (req.headers && req.headers['x-cuenta']) || String(quien.uid);
    return cuentas.permitida(uid) ? String(uid) : null;
}
function guardarSesionFirmada(req, res, uid, acceso) {
    agregarCookie(res, cookie(req, COOKIE, db.firmar({ uid, ...(acceso ? { acceso } : {}), hasta: Date.now() + MAX_AGE * 1000 }), MAX_AGE));
}
function borrarSesion(req, res) {
    agregarCookie(res, cookie(req, COOKIE, '', 0));
}

async function pedirToken(params) {
    const r = await fetch(`${API}/oauth/token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: new URLSearchParams({ client_id: CLIENT_ID(), client_secret: CLIENT_SECRET(), ...params }).toString()
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.access_token) {
        const e = new Error(data.message || data.error || `ML respondió ${r.status} al pedir el token`);
        e.status = r.status;
        throw e;
    }
    return data;
}
const sesionDeToken = (t, extra) => ({
    at: t.access_token, rt: t.refresh_token, exp: Date.now() + (t.expires_in || 21600) * 1000,
    uid: t.user_id, ...extra
});

// Devuelve una sesión con access token vigente (lo renueva si venció) o null si no hay login.
async function sesionValida(req, res) {
    if (db.activa()) {
        const quien = await sesionFirmada(req);
        const uid = quien && cuentaDe(req, quien);
        if (!uid) return null;
        try { return await cuentas.sesionDe(uid, pedirToken); } catch (e) {
            console.warn('No se pudo renovar el token de ML:', e.status || '', e.message);
            return null;
        }
    }
    const s = leerSesion(req);
    if (!s || !s.rt) return null;
    if (s.at && s.exp > Date.now() + 120000) return s;
    try {
        const t = await pedirToken({ grant_type: 'refresh_token', refresh_token: s.rt });
        const nueva = sesionDeToken(t, { uid: t.user_id || s.uid, nick: s.nick });
        guardarSesion(req, res, nueva);
        return nueva;
    } catch (e) {
        // No se borra la cookie: el refresh token de ML es de un solo uso y, si dos pedidos lo
        // renuevan a la vez, el segundo falla aunque el primero haya guardado uno nuevo. Borrarla
        // acá pisaba esa sesión buena y desconectaba la página. Si el token de verdad fue revocado,
        // la página muestra "no conectado" y al volver a conectar se reemplaza la cookie.
        console.warn('No se pudo renovar el token de ML:', e.status || '', e.message);
        return null;
    }
}

async function mlGet(path, token, extra = {}) {
    const r = await fetch(API + path, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', ...extra } });
    const data = await r.json().catch(() => null);
    return { status: r.status, ok: r.ok, data };
}

// Publicaciones de a una (/items/{id}). ML dio de baja /items?ids= para esta app
// ("Resource deprecated - client no longer allowed", nov-2026). Devuelve { id: item }.
async function itemsUnoAUno(ids, atributos, token, limite = 6) {
    const mapa = {};
    await mapLimit([...new Set(ids)], limite, async (id) => {
        const r = await mlGet(`/items/${id}?attributes=${atributos}`, token);
        if (r.ok && r.data && r.data.id) mapa[r.data.id] = r.data;
    });
    return mapa;
}

// Ejecuta fn sobre cada elemento con como máximo "limite" llamadas en paralelo.
async function mapLimit(items, limite, fn) {
    const out = new Array(items.length);
    let i = 0;
    const workers = Array.from({ length: Math.min(limite, items.length) }, async () => {
        while (i < items.length) {
            const k = i++;
            out[k] = await fn(items[k], k);
        }
    });
    await Promise.all(workers);
    return out;
}

function json(res, status, obj) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(obj));
}

const nuevoState = () => crypto.randomBytes(16).toString('hex');

module.exports = {
    API, AUTH_URL, COOKIE, STATE_COOKIE, CLIENT_ID, configurado, redirectUri, leerCookies, cookie, agregarCookie,
    leerSesion, guardarSesion, borrarSesion, sesionFirmada, cuentaDe, guardarSesionFirmada, pedirToken, sesionDeToken, sesionValida, mlGet, mapLimit, itemsUnoAUno, json, nuevoState
};
