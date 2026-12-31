// Aviso de Inicio: qué precios conviene tocar hoy según Competencia ML. Solo muestra; no cambia nada.
// filas: una por SKU, con lo que ya calculó Competencia ML (ver filasParaInicio en app.js).
const PRECIOS_HOY = { subaMinima: 0.03, comparables: 3 };

function preciosParaHoy(filas) {
    // Para la portada no alcanza con una sola publicación que nunca vendió: tiene que ganar el catálogo, vender o haber varias
    const firme = (f) => f.rival.manual || f.rival.gana || f.rival.vendidas > 0 || f.comparados >= PRECIOS_HOY.comparables;
    const vivas = filas.filter(f => f.stock > 0 && f.rival && !f.visto && f.margen != null);
    const orden = (l, valor) => l.sort((a, b) => b.ventas - a.ventas || valor(b) - valor(a));
    // Hoy se vende por debajo del mínimo, y el más barato de los demás está por encima: se puede salir de la pérdida
    const pierden = orden(vivas.filter(f => f.margen < 0 && f.hasta > f.minimo && f.hasta > f.precio).map(f => ({ ...f, sugerido: Math.ceil(f.minimo) })), f => -f.margen);
    // Si ya gana el catálogo se deja como está: subir puede hacer que lo pierda
    const suben = orden(vivas.filter(f => f.margen >= 0 && f.hasta >= f.precio * (1 + PRECIOS_HOY.subaMinima) && !f.ganaCatalogo && firme(f))
        .map(f => ({ ...f, sugerido: Math.floor(f.hasta), mas: (f.hasta - f.precio) * f.neto })), f => f.mas);
    const bajan = orden(vivas.filter(f => f.bajarA && !f.ganaCatalogo && firme(f)).map(f => ({ ...f, sugerido: Math.round(f.bajarA) })), f => f.quedaria);
    return { pierden, suben, bajan };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { preciosParaHoy };

function pintarPreciosHoy(caja, filas, leida) {
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const plata = (x) => (x < -0.5 ? '−' : '') + '$\u00a0' + Math.abs(Math.round(x)).toLocaleString('es-AR');
    const A_LA_VISTA = 3, { pierden, suben, bajan } = preciosParaHoy(filas), total = pierden.length + suben.length + bajan.length;
    caja.hidden = !total;
    if (!total) return;
    const fila = (f, texto) => `<li><div><a href="https://articulo.mercadolibre.com.ar/${esc(f.mla.replace(/^MLA/i, 'MLA-'))}" target="_blank" rel="noopener">${esc(f.desc)}</a>
        <small>${esc(f.sku)} · ${f.ventas} ${f.ventas === 1 ? 'vendida' : 'vendidas'} en 90 días · stock ${f.stock}</small></div>
        <div><b>${plata(f.precio)} → ${plata(f.sugerido)}</b>${f.esKit ? ' cada una' : ''}<small>${texto(f)}</small></div>
        <button type="button" data-sku="${esc(f.sku)}" aria-label="Revisar ${esc(f.sku)} en Competencia ML">Revisar</button></li>`;
    const grupo = (titulo, nota, l, texto) => !l.length ? '' : `<h4>${titulo} <span>${l.length}</span></h4><p>${nota}</p>
        <ul>${l.slice(0, A_LA_VISTA).map(f => fila(f, texto)).join('')}</ul>
        ${l.length > A_LA_VISTA ? `<details><summary>Ver ${l.length - A_LA_VISTA === 1 ? 'la otra' : `las otras ${l.length - A_LA_VISTA}`}</summary><ul>${l.slice(A_LA_VISTA).map(f => fila(f, texto)).join('')}</ul></details>` : ''}`;
    caja.innerHTML = `<h3>${total === 1 ? 'Un precio para revisar' : `${total} precios para revisar`}</h3>
        <p>Los cambiás vos en Mercado Libre. Si ya miraste uno, tocá Revisar y tildalo como listo: sale de este aviso hasta que cambie tu precio. Competencia leída: ${esc(leida)}</p>
        ${grupo('Vendés perdiendo plata', 'Con este precio dejás de perder y seguís siendo la opción más barata.', pierden, f => `Hoy perdés ${plata(-f.margen)} por venta. El más barato de los demás está a ${plata(f.rival.precio)}`)}
        ${grupo('Podés subir', 'Seguís siendo la opción más barata.', suben, f => `Ganás ${plata(f.mas)} más por venta. El siguiente está a ${plata(f.rival.precio)}`)}
        ${grupo('Podés bajar', 'Pasás a ser la opción más barata sin perder plata.', bajan, f => `Te quedan ${plata(f.quedaria)} por venta. Hoy te ganan con ${plata(f.rival.precio)}`)}`;
}
