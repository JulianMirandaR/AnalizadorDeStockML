// Precios que parecen mal cargados. Compara cada publicación con las del mismo SKU, con productos de
// nombre parecido y con su precio anterior. Solo avisa: no cambia ningún precio.
function preciosRaros(filas, anteriores = {}) {
    const mediana = (l) => { const o = [...l].sort((a, b) => a - b), m = o.length >> 1; return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2; };
    const agrupar = (l, clave) => { const g = new Map(); l.forEach(f => { const k = clave(f); if (k) g.has(k) ? g.get(k).push(f) : g.set(k, [f]); }); return g; };
    const palabras = (t) => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ');
    const lejos = (p, ref, veces) => p > ref * veces ? 'caro' : p < ref / veces ? 'barato' : '';
    const l = filas.filter(f => f.precio > 0);
    const porSku = agrupar(l, f => String(f.sku || '').trim().toUpperCase());
    // Cuanto más específico el nombre, menos diferencia se tolera
    const nombres = [[3, 8, 8], [2, 8, 10], [1, 10, 20]].map(([n, minimo, veces]) => {
        const clave = (f) => { const p = palabras(f.titulo); return p.length >= n ? p.slice(0, n).join(' ') : ''; };
        const ref = new Map([...agrupar(l, clave)].filter(([, g]) => g.length >= minimo).map(([k, g]) => [k, mediana(g.map(f => f.precio))]));
        return { clave, ref, veces };
    });
    const general = l.length >= 20 ? mediana(l.map(f => f.precio)) : 0;
    const salida = [];
    for (const f of l) {
        let r = null;
        const antes = anteriores[f.mla], parecido = nombres.find(n => n.ref.has(n.clave(f)));
        const refNombre = parecido && parecido.ref.get(parecido.clave(f));
        const grupo = porSku.get(String(f.sku || '').trim().toUpperCase()) || [];
        if (grupo.length > 1) {
            // Contra el valor central del grupo, para que una mal cargada no haga ver raras a las demás
            const ref = mediana((grupo.length > 2 ? grupo : grupo.filter(x => x !== f)).map(x => x.precio)), t = lejos(f.precio, ref, 2.5);
            // Con una sola gemela no se sabe cuál está mal: se avisa por la que más se aleja de productos parecidos
            const dist = (p) => Math.abs(Math.log(p / refNombre));
            if (t && (grupo.length > 2 || !refNombre || dist(f.precio) >= dist(ref))) r = { tipo: t, ref, porque: 'sku' };
        }
        if (!r && parecido) { const t = lejos(f.precio, refNombre, parecido.veces); if (t) r = { tipo: t, ref: refNombre, porque: 'nombre', nombre: parecido.clave(f) }; }
        // Contra todo el catálogo solo si no hay con qué compararla, o si es un disparate
        if (!r && general && f.precio > general * (parecido ? 1000 : 100)) r = { tipo: 'caro', ref: general, porque: 'general' };
        if (!r && antes > 0) { const t = lejos(f.precio, antes, 2); if (t) r = { tipo: t, ref: antes, porque: 'cambio' }; }
        if (!r) continue;
        // Un caro por nombre parecido puede ser legítimo (tambor de 209 l, repuesto de camión): solo es casi
        // seguro si la diferencia es enorme. Las baratas van siempre arriba, porque se pueden vender a pérdida.
        const seguro = r.tipo === 'barato' || r.porque === 'sku' || r.porque === 'cambio' || f.precio > r.ref * (r.porque === 'general' ? 1000 : 50);
        salida.push({ mla: f.mla, uid: String(f.uid), sku: f.sku, titulo: f.titulo, precio: f.precio, seguro, ...r });
    }
    // Primero las baratas (se pueden vender a pérdida) y, en cada grupo, las que más se alejan
    const veces = (x) => Math.abs(Math.log(x.precio / x.ref));
    return salida.sort((a, b) => (a.tipo === 'caro') - (b.tipo === 'caro') || veces(b) - veces(a));
}

// Un barato que deja buena ganancia con el costo de tus listas no es un error, siempre que la lista hable del mismo
// producto: si el SKU es de otra cosa, ese costo no prueba nada y se avisa qué dice la lista.
// costos: { mla: { grupo, queda, prov, detalle, manual } }
function descartarConCosto(raros, costos, mismoProducto) {
    return raros.flatMap(r => {
        const c = costos[r.mla];
        if (r.tipo !== 'barato' || !c || c.costo == null) return [r];
        const mismo = c.manual || !c.otro && mismoProducto(r.titulo, c.prov, c.detalle);
        if (!mismo) return [c.detalle ? { ...r, lista: c.detalle } : r];
        return c.grupo === 'bien' ? [] : [c.queda < 0 ? { ...r, pierde: -c.queda } : r];
    });
}

module.exports = { preciosRaros, descartarConCosto };
