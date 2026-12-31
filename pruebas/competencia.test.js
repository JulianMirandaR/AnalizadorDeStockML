const test = require('node:test'), assert = require('node:assert');
const { baseNueva, mlSimulado, llamar } = require('./simulado');
const db = require('../api/_lib/db'), cuentas = require('../api/_lib/cuentas'), costos = require('../api/_lib/costos');
const { correr, CFG } = require('../tareas/diario'), api = require('../api/ml/sinventas');
CFG.esperaBase = 1;
const T = 'Neumático Marca 205/45 R17 Modelo';
const sku = (s) => ({ attributes: [{ id: 'SELLER_SKU', value_name: s }] });
const cookie = () => 'ml_auth=' + db.firmar({ uid: 100, hasta: Date.now() + 60000 });
const leer = async (ver) => JSON.parse((await llamar(api, { url: '/api/ml/sinventas?ver=' + ver, cookie: cookie() })).cuerpo);

async function preparar(armar) {
    await baseNueva(); const M = mlSimulado();
    for (const uid of [100, 200]) await cuentas.guardar({ user_id: uid, access_token: 'at-' + uid, refresh_token: uid + ':rt0', expires_in: 21600 }, 'C' + uid);
    armar(M);
    await costos.preparar();
    await costos.guardarLista('stock', 'x.xlsx', [['A1', 500, '', T]], true);
    await correr();
    return M;
}

test('junta la competencia por SKU sin contar lo nuestro, los kits ni otras medidas', async () => {
    const M = await preparar(M => {
        M.item(100, 'MLA1', { title: T, price: 1000, catalog_product_id: 'MLA900', ...sku('A1'), cat: ['competing', 850, 'MLA77', 950],
            otras: [[1000, T, 3], [990, T + ' b', 1], [1100, T + ' c', 9], [950, T + ' d', 7], [1300, 'Kit 2 ' + T, 1], [700, 'Neumático Marca 175/65 R14', 1], [1050, T + ' otra cuenta', 1]] });
        M.item(100, 'MLA2', { title: 'Kit 2 ' + T, price: 1900, ...sku('kitx2-A1'), otras: [[1800, 'Kit 2 ' + T, 1]] });
        M.item(200, 'MLA3', { title: T, price: 1050, ...sku('A1') });
        M.item(100, 'MLA4', { title: 'Filtro', price: 50, category_id: 'MLA999', ...sku('F1'), otras: [[40, 'Filtro', 1]] });
    });
    assert.ok(!M.pedidos.some(p => p.includes('MLA4/details')));
    const d = await leer('competencia'), [a] = d.skus;
    assert.deepEqual(d.skus.map(s => s.sku), ['A1']); assert.ok(d.competencia && d.leido);
    assert.deepEqual(a.rivales.map(r => r[0]), [950, 990, 1100]);
    assert.deepEqual(a.rivales[0].slice(2), [7, 'MLA900', 'MLA77']);
    assert.equal(a.mla, 'MLA1'); assert.equal(a.costo, 605); assert.equal(a.mlas.length, 2); assert.ok(Math.abs(a.com - 0.13) < 1e-9);
    assert.equal(a.ganaCatalogo.para, 850); assert.equal(a.ganaCatalogo.gana, false); assert.ok(a.ganaCatalogo.minimo > 605);
});

test('si nosotros ganamos el catálogo, no somos nuestro propio rival', async () => {
    await preparar(M => M.item(100, 'MLA1', { title: T, price: 1000, catalog_product_id: 'MLA900', ...sku('A1'), cat: ['winning', 1000, 'MLA1', 1000] }));
    const [a] = (await leer('competencia')).skus;
    assert.deepEqual(a.rivales, []); assert.equal(a.ganaCatalogo.gana, true);
});

test('una falla de ML conserva lo anterior y lo viejo no se usa', async () => {
    const M = await preparar(M => M.item(100, 'MLA1', { title: T, price: 1000, ...sku('A1'), otras: [[900, T + ' b', 1]] }));
    M.fallas['/suggestions/'] = { estado: 403, veces: 1 };
    await correr({ forzar: true });
    assert.equal((await leer('competencia')).skus[0].rivales.length, 1);
    const [c] = await db.q('select detalle from corridas where uid = 100 order by id desc limit 1');
    assert.match(c.detalle.avisos.join(), /competencia de 1 cubiertas/);
    await db.q("update publicaciones set competencia_fecha = now() - interval '5 days'");
    const d = await leer('competencia');
    assert.deepEqual(d.skus[0].rivales, []); assert.equal(d.competencia, null);
});

test('Product Ads compara el precio propuesto sin contar la otra cuenta', () => {
    const { resumirCompetencia: r, filtroOtraCuenta } = require('../publicidad'), no = () => false, c = { fecha: '2026-01-01', precios: [[90, 'MLA7'], [110], [120]] };
    assert.equal(r(110, c, no).lugar, true); assert.equal(r(115, c, no).lugar, false); assert.equal(r(null, c, no).lugar, null); assert.equal(r(1, null, no), null);
    const f = filtroOtraCuenta([{ mla: 'MLA7', title: 'x', precio: 1 }, { mla: 'MLA8', title: T, precio: 110.2 }]);
    assert.deepEqual(r(115, c, f(T)), { desde: 120, vendedores: 1, fecha: '2026-01-01', lugar: true });
    assert.equal(r(115, c, f('Neumático 175/65 R14')).vendedores, 2);
});
