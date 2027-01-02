const test = require('node:test'), assert = require('node:assert');
const { baseNueva, mlSimulado } = require('./simulado');
const db = require('../api/_lib/db'), cuentas = require('../api/_lib/cuentas');
const { correr, CFG } = require('../tareas/diario');
const { preciosRaros, descartarConCosto } = require('../api/_lib/precios');
const costos = require('../api/_lib/costos');
CFG.esperaBase = 1;
let k = 0;
const p = (titulo, precio, sku = null) => ({ mla: 'MLA' + (++k), uid: 100, sku, titulo, precio });
const base = () => Array.from({ length: 20 }, (_, i) => p('Kit 2 Amortiguadores auto ' + i, 200000 + i * 5000));
test('precios normales no dan avisos', () => assert.deepEqual(preciosRaros(base()), []));
test('por nombre parecido: baratas primero y caras según cuánto se alejan', () => {
    const r = preciosRaros([...base(), p('Kit 2 Amortiguadores camión', 2900000), p('Kit 2 Amortiguadores mal', 1698785886), p('KIT 2 AMORTIGUADORES barato', 9000)]);
    assert.deepEqual(r.map(x => [x.tipo, x.precio, x.seguro]), [['barato', 9000, true], ['caro', 1698785886, true], ['caro', 2900000, false]]);
});
test('por SKU: avisa la que está mal y no sus gemelas', () => {
    const r = preciosRaros([p('Mate', 19999, 'M1'), p('Mate', 22000, 'm1 '), p('Mate', 23838808, 'M1')]);
    assert.deepEqual(r.map(x => [x.precio, x.porque]), [[23838808, 'sku']]);
    const dos = preciosRaros([...base(), p('Kit 2 Amortiguadores a', 210000, 'Z'), p('Kit 2 Amortiguadores b', 700000, 'Z')]);
    assert.deepEqual(dos.map(x => x.precio), [700000]);
});
test('por cambio brusco, no por una promoción normal', () => {
    const l = base(); const antes = { [l[0].mla]: l[0].precio * 3, [l[1].mla]: l[1].precio * 1.4 };
    assert.deepEqual(preciosRaros(l, antes).map(x => [x.mla, x.tipo, x.porque]), [[l[0].mla, 'barato', 'cambio']]);
});
test('la tarea diaria guarda los avisos en el resumen de cada cuenta', async () => {
    await baseNueva(); const M = mlSimulado();
    for (const uid of [100, 200]) await cuentas.guardar({ user_id: uid, access_token: 'at-' + uid, refresh_token: uid + ':rt0', expires_in: 21600 }, 'C' + uid);
    M.item(100, 'MLA1'); M.item(100, 'MLA2'); M.item(200, 'MLA3');
    const raros = async (uid) => (await db.q('select datos from resumenes where uid = $1', [uid]))[0].datos.preciosRaros;
    await correr({ log: () => {} });
    assert.deepEqual(await raros(100), []);
    M.items.MLA2.price = 900;
    await correr({ log: () => {}, forzar: true });
    assert.deepEqual((await raros(100)).map(x => [x.mla, x.ref, x.porque]), [['MLA2', 100, 'cambio']]);
    assert.deepEqual(await raros(200), []);
});
test('un producto caro que vale lo mismo que sus parecidos no se marca', () => {
    const chicos = Array.from({ length: 60 }, (_, i) => p('Tornillo ' + i, 1000 + i));
    assert.deepEqual(preciosRaros([...chicos, ...base()]), []);
    const solo = preciosRaros([...chicos, p('Elevador hidráulico', 200000)]);
    assert.deepEqual(solo.map(x => [x.porque, x.seguro]), [['general', false]]);
});
test('un barato que gana bien no se marca, salvo que la lista hable de otro producto', () => {
    const r = (mla, titulo, tipo = 'barato') => ({ mla, titulo, tipo }), c = (prov, detalle, x = {}) => ({ costo: 10, grupo: 'bien', queda: 5, prov, detalle, ...x });
    const s = descartarConCosto([r('A', 'Elástico Parabólico Hoja 11 Camión'), r('B', 'Elástico Trasero Camión'), r('C', 'Elástico Parabólico Delantero'), r('D', 'Elástico 2da Hoja'), r('E', 'Kit Amortiguador'), r('F', 'Disco de freno', 'caro'), r('G', 'Cubierta 205/55 R16'), r('H', 'Cubierta 205/55 R16'), r('I', 'Otra cosa'), r('J', 'Disco de freno')], {
        A: c('asicha', '11* CAMION'), B: c('asicha', '3* FURGON'), C: c('asicha', 'SOPORTE CRICKET'), D: c('asicha', '2* X', { grupo: 'pierde', queda: -7 }), F: c('etman', 'DISCO X'),
        G: c('stock', 'NEUMATICO 205/55R16'), H: c('stock', 'NEUMATICO 195/65R15'), I: c(null, '', { manual: true }), J: c('etman', 'DISCOS X', { grupo: 'dudoso' }) }, costos.mismoProducto);
    assert.deepEqual(s.map(x => [x.mla, x.lista || x.pierde || '']), [['B', '3* FURGON'], ['C', 'SOPORTE CRICKET'], ['D', 7], ['E', ''], ['F', ''], ['H', 'NEUMATICO 195/65R15'], ['J', '']]);
});
test('la tarea diaria usa los costos cargados para no avisar de más', async () => {
    await baseNueva(); const M = mlSimulado(), antes = process.env.ML_CUENTAS; process.env.ML_CUENTAS = '100';
    try {
        await cuentas.guardar({ user_id: 100, access_token: 'at-100', refresh_token: '100:rt0', expires_in: 21600 }, 'P');
        for (let i = 1; i <= 20; i++) M.item(100, 'MLA' + i, { title: 'Kit 2 Amortiguadores ' + i, price: 200000 });
        M.item(100, 'MLA50', { title: 'Kit 2 Amortiguadores chico', price: 9000 }); M.item(100, 'MLA51', { title: 'Kit 2 Amortiguadores mal', price: 9000 });
        await costos.preparar(); await costos.guardarLista('stock', 'x.xlsx', [['SKU-MLA50', 4000, '', 'KIT AMORTIGUADORES'], ['SKU-MLA51', 90000, '', 'KIT AMORTIGUADORES']], true);
        await correr({ log: () => {} });
        const r = (await db.q('select datos from resumenes'))[0].datos.preciosRaros;
        assert.deepEqual(r.map(x => x.mla), ['MLA51']); assert.ok(r[0].pierde > 0);
    } finally { process.env.ML_CUENTAS = antes; }
});
