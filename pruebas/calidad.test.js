const test = require('node:test'), assert = require('node:assert');
const { baseNueva, mlSimulado, orden, llamar } = require('./simulado');
const db = require('../api/_lib/db'), cuentas = require('../api/_lib/cuentas'), costos = require('../api/_lib/costos');
const { correr, CFG } = require('../tareas/diario');
const { listar, agrupar, faltantes } = require('../api/_lib/calidad'), api = require('../api/ml/sinventas');
CFG.esperaBase = 1;
test('guarda el puntaje y lo pendiente, y lo cruza con ventas y ganancia', async () => {
    await baseNueva(); const M = mlSimulado();
    for (const uid of [100, 200]) await cuentas.guardar({ user_id: uid, access_token: 'at-' + uid, refresh_token: uid + ':rt0', expires_in: 21600 }, 'C' + uid);
    M.item(200, 'MLA9'); M.item(100, 'MLA1', { calidad: [64, 'UP_HAS_PROMOTIONS', 'UP_PICTURES_QUANTITY_MIN', 'REGLA_NUEVA'], pictures: [1, 2] });
    M.item(100, 'MLA2', { calidad: [100] }); M.item(100, 'MLA3');
    M.ordenes[100] = [orden(1, 'MLA1', 3, 2), orden(2, 'MLA1', 4, 5, 'cancelled')];
    await costos.preparar(); await costos.guardarLista('stock', 'a', [['SKU-MLA1', 60, '', 'X']], true);
    await correr({ log: () => {} });
    const ver = async () => { const d = await listar(100); return Object.fromEntries(d.filas.map(f => [f[0], Object.fromEntries(d.campos.map((c, i) => [c, f[i]]))])); };
    let v = await ver();
    assert.deepEqual([v.MLA1.calidad, v.MLA1.faltan, v.MLA1.vendidas, v.MLA1.queda], [64, ['fotos', 'promo', 'otra'], 2, 1]);
    assert.deepEqual([v.MLA2.calidad, v.MLA2.faltan, v.MLA3.calidad, v.MLA3.faltan], [100, [], null, null]);
    // Si ML deja de darlo se conserva el último; si mejora, se actualiza
    M.items.MLA2.calidad = null; M.items.MLA1.calidad = [90, 'UP_HAS_SHORTS']; await db.q("update publicaciones set calidad_fecha = now() - interval '2 days'");
    await correr({ log: () => {}, forzar: true }); v = await ver();
    assert.deepEqual([v.MLA1.calidad, v.MLA1.faltan, v.MLA2.calidad], [90, ['video'], 100]);
    const cookie = 'ml_auth=' + db.firmar({ uid: 100, hasta: Date.now() + 1e6 });
    const r = await llamar(api, { url: '/api/ml/sinventas?ver=calidad', cookie }); assert.equal(r.estado, 200); assert.equal(JSON.parse(r.cuerpo).filas.length, 3);
    assert.equal((await llamar(api, { url: '/api/ml/sinventas?ver=calidad' })).estado, 401);
    assert.equal((await llamar(api, { url: '/api/ml/sinventas?ver=calidad&cuenta=999', cookie })).estado, 403);
    assert.deepEqual(agrupar(null), []);
    // ML sigue pidiendo fotos con una evaluación vieja, pero la publicación ya tiene las 3
    const r3 = ['UP_PICTURES_QUANTITY_MIN', 'UP_HAS_SHORTS'];
    assert.deepEqual([faltantes(r3, 3), faltantes(r3, 2), faltantes(r3, null)], [['video'], ['fotos', 'video'], ['fotos', 'video']]);
});
