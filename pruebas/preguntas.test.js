// Preguntas: leerlas, sugerir con Claude (simulado) y responder solo con el clic
const test = require('node:test'), assert = require('node:assert'), { Readable } = require('stream');
const { baseNueva, mlSimulado, haceDias } = require('./simulado');
const db = require('../api/_lib/db'), cuentas = require('../api/_lib/cuentas'), P = require('../api/_lib/preguntas'), api = require('../api/ml/sinventas');
const entrada = (uid = 100) => 'ml_auth=' + db.firmar({ uid, hasta: Date.now() + 1e6 });
function pedir(datos, { cookie = entrada(), cuenta, todo } = {}) {
    const req = Readable.from(datos ? [Buffer.from(JSON.stringify(datos))] : []);
    Object.assign(req, { method: datos ? 'POST' : 'GET', url: '/api/ml/sinventas?ver=preguntas' + (todo ? '&todo=1' : ''), headers: { cookie, host: 'x.test', ...(cuenta ? { 'x-cuenta': cuenta } : {}) } });
    return new Promise(ok => { const res = { statusCode: 200, setHeader() {}, getHeader() {}, end: (c) => ok({ estado: res.statusCode, d: JSON.parse(c) }) }; api(req, res); });
}
const pregunta = (id, mla, extra = {}) => ({ id, seller_id: 100, item_id: mla, text: '¿Sirve para ' + id + '?', status: 'UNANSWERED', date_created: haceDias(0), from: { id: 999777 }, ...extra });
async function armar() {
    await baseNueva(); const M = mlSimulado(); P.olvidar(); P.usarCliente(null); delete process.env.ANTHROPIC_API_KEY;
    for (const uid of [100, 200]) await cuentas.guardar({ user_id: uid, access_token: 'at-' + uid, refresh_token: uid + ':rt0', expires_in: 21600 }, 'C' + uid);
    M.item(100, 'MLA1', { title: 'Amortiguador Hilux' });
    M.preguntas = [pregunta(1, 'MLA1'), pregunta(2, 'MLA1'), pregunta(3, 'MLA1', { status: 'ANSWERED', answer: { text: '¡Hola! Sí. ¡Saludos!' } }), pregunta(4, 'MLA2', { seller_id: 200 }), pregunta(5, 'MLA1', { hold: true })];
    return M;
}
const propuesta = (x) => ({ stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'u9', name: 'proponer_respuesta', input: { respuesta: '¡Hola! Sí, sirve. ¡Saludos!', seguridad: 'confirmado', motivo: 'Está en la ficha', falta: '', fuentes: ['https://fabrica.test/a', 'javascript:alert(1)'], ...x } }] });
function claude(respuestas) { const pedidos = []; P.usarCliente({ beta: { messages: { create: async (p) => { pedidos.push(structuredClone(p)); const r = respuestas.shift(); if (r instanceof Error) throw r; return r; } } } }); return pedidos; }

test('muestra las de la cuenta elegida, sin datos del comprador, y no usa la base en cada vuelta', async () => {
    await armar();
    const r = await pedir(); assert.equal(r.estado, 200); assert.deepEqual(r.d.preguntas.map(p => p.id), [2, 1]); assert.equal(r.d.ia, false);
    assert.equal(r.d.preguntas[0].producto.titulo, 'Amortiguador Hilux'); assert.ok(!JSON.stringify(r.d).includes('999777'));
    assert.deepEqual((await pedir(null, { cuenta: '200' })).d.preguntas.map(p => p.id), [4]);
    db.usarConexion(async () => { throw new Error('no tenía que consultar la base'); });
    assert.equal((await pedir()).estado, 200);
    assert.equal((await pedir(null, { cookie: '' })).estado, 401); assert.equal((await pedir(null, { cuenta: '300' })).estado, 403);
});
test('si Mercado Libre no da permiso lo dice, y si el token venció lo vuelve a leer', async () => {
    const M = await armar();
    M.fallas['/questions/search'] = { estado: 401, veces: 1 }; assert.equal((await pedir()).estado, 200);
    M.fallas['/questions/search'] = { estado: 403, veces: 1 }; const r = await pedir(); assert.equal(r.estado, 409); assert.equal(r.d.permiso, true);
});
test('sugiere con los datos de la publicación, busca entre las propias y no repite el gasto', async () => {
    const M = await armar();
    assert.match((await pedir({ accion: 'sugerir', id: 1 })).d.error, /no están activadas/);
    await db.q(`insert into publicaciones (mla, uid, titulo, precio, stock, estado, actualizada) values ('MLA7', 100, 'Amortiguador Trasero Hílux', 50, 3, 'active', now()), ('MLA8', 200, 'Amortiguador Hilux', 40, 3, 'active', now())`);
    await pedir({ accion: 'datos', texto: 'DOT 2026' });
    const c = claude([{ stop_reason: 'pause_turn', container: { id: 'c1' }, content: [{ type: 'text', text: 'x' }] },
        { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: 'u1', name: 'buscar_publicaciones', input: { palabras: 'amortiguador hilux' } }] }, propuesta()]);
    const r = await pedir({ accion: 'sugerir', id: 1, dato: 'es la última' });
    assert.deepEqual(r.d, { respuesta: '¡Hola! Sí, sirve. ¡Saludos!', confirmado: true, motivo: 'Está en la ficha', falta: '', fuentes: ['https://fabrica.test/a'] });
    const texto = c[0].messages[0].content; for (const x of ['Descripción de MLA1', 'DOT 2026', 'es la última', '¡Hola! Sí. ¡Saludos!']) assert.ok(texto.includes(x), x);
    assert.ok(!texto.includes('SKU-MLA1') && !texto.includes('999777')); assert.equal(c[1].container, 'c1');
    const hallado = c[2].messages.at(-1).content[0].content; assert.ok(hallado.includes('MLA-7') && !hallado.includes('MLA-8')); // solo de esta cuenta
    assert.equal((await pedir({ accion: 'sugerir', id: 1 })).d.confirmado, true); assert.equal(c.length, 3);               // guardada
    assert.deepEqual(Object.keys((await pedir(null, { todo: true })).d.sugerencias), ['1']);
    claude([propuesta({ respuesta: '¡Hola! El DOT es [COMPLETAR DOT].' })]); assert.equal((await pedir({ accion: 'sugerir', id: 1, otra: true })).d.confirmado, false);
    assert.equal((await pedir({ accion: 'sugerir', id: 4 })).estado, 409);                                                  // de la otra cuenta
    claude([{ stop_reason: 'refusal', content: [] }]); assert.equal((await pedir({ accion: 'sugerir', id: 2 })).estado, 502);
    claude([Object.assign(new Error('x'), { status: 401 })]); assert.match((await pedir({ accion: 'sugerir', id: 2 })).d.error, /clave/);
    assert.ok(!M.respuestas);                                                                                              // sugerir nunca envía
});
test('responde una sola vez, solo si sigue pendiente y es de la cuenta elegida', async () => {
    const M = await armar(); M.permitirRespuestas = true;
    for (const [id, texto] of [[1, ''], [1, 'x'.repeat(2001)], [1, 'El DOT es [COMPLETAR]'], ['1 or 1', 'hola'], [3, 'hola'], [4, 'hola'], [99, 'hola']]) assert.ok((await pedir({ accion: 'responder', id, texto })).estado >= 400, String(id));
    assert.ok(!M.respuestas);
    assert.equal((await pedir({ accion: 'responder', id: 1, texto: ' ¡Hola! Sí ' })).estado, 200); assert.deepEqual(M.respuestas, [{ question_id: 1, text: '¡Hola! Sí' }]);
    assert.equal((await pedir({ accion: 'responder', id: 1, texto: 'otra' })).estado, 409); assert.equal(M.respuestas.length, 1);
    assert.deepEqual((await pedir()).d.preguntas.map(p => p.id), [2]);
    assert.equal((await db.q(`select despues from cambios where campo = 'respuesta'`))[0].despues, '¡Hola! Sí');
    assert.equal((await pedir({ accion: 'toString' })).estado, 400);
});
