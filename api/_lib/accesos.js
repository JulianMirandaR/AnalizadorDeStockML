// Entrar a la app desde otro navegador sin volver a autorizar en Mercado Libre (ahí solo puede la cuenta dueña).
// Un navegador ya conectado crea un código de un solo uso, que vence a los minutos; el otro lo cambia por su propia
// sesión. Cada navegador habilitado queda anotado y se le puede quitar el acceso. El código se guarda como huella.
const crypto = require('crypto');
const db = require('./db');

const MINUTOS = 10, INTENTOS = 10, LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // sin las que se confunden
const ESQUEMA = [
    'create table if not exists codigos_acceso (huella text primary key, uid bigint not null, vence timestamptz not null, fallos int not null default 0)',
    'create table if not exists accesos (id text primary key, uid bigint not null, nombre text, creado timestamptz not null default now())'
];
const preparar = async () => { await db.asegurarEsquema(); for (const s of ESQUEMA) await db.q(s); };
const limpio = (c) => String(c == null ? '' : c).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 20);
const huella = (c) => db.firmar({ codigo: limpio(c) }).split('.')[1];

async function crear(uid) {
    await preparar();
    const c = Array.from({ length: 8 }, () => LETRAS[crypto.randomInt(LETRAS.length)]).join('');
    await db.q('delete from codigos_acceso where uid = $1 or vence < now()', [uid]); // vale solo el último
    await db.q(`insert into codigos_acceso (huella, uid, vence) values ($1, $2, now() + interval '${MINUTOS} minutes')`, [huella(c), uid]);
    return { codigo: c.slice(0, 4) + '-' + c.slice(4), minutos: MINUTOS };
}

// Devuelve { id, uid } o null. Con varios intentos errados el código vigente deja de servir.
async function canjear(codigo, navegador) {
    await preparar();
    const c = (await db.q('delete from codigos_acceso where huella = $1 and vence > now() and fallos < $2 returning uid::text as uid', [huella(codigo), INTENTOS]))[0];
    if (!c) { await db.q('update codigos_acceso set fallos = fallos + 1'); return null; }
    const id = crypto.randomBytes(16).toString('hex');
    await db.q('insert into accesos (id, uid, nombre) values ($1, $2, $3)', [id, c.uid, nombreDe(navegador)]);
    return { id, uid: Number(c.uid) };
}
function nombreDe(ua) {
    ua = String(ua || '');
    const n = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navegador';
    const s = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone o iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : '';
    return s ? `${n} en ${s}` : n;
}

const vigente = async (id, uid) => { await preparar(); return !!(await db.q('select 1 from accesos where id = $1 and uid = $2', [String(id), uid]))[0]; };
const listar = async (uid) => { await preparar(); return db.q('select nombre, creado from accesos where uid = $1 order by creado desc', [uid]); };
const quitar = async (uid) => { await preparar(); await db.q('delete from codigos_acceso where uid = $1', [uid]); return (await db.q('delete from accesos where uid = $1 returning id', [uid])).length; };
const salir = async (id) => { await preparar(); await db.q('delete from accesos where id = $1', [String(id)]); };

module.exports = { crear, canjear, vigente, listar, quitar, salir, INTENTOS };
