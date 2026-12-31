// Aviso de Inicio: qué precios conviene tocar hoy según Competencia ML. Solo muestra; no cambia nada.
// filas: una por SKU, con lo que ya calculó Competencia ML (ver filasParaInicio en app.js).
const PRECIOS_HOY = { subaMinima: 0.03, comparables: 3, parejo: 0.02, rebajaPosible: 0.1, costoRaro: 1.4 };

// Se vende a pérdida y alcanza con subir al mínimo: se sigue siendo el más barato
const seArreglaSubiendo = (f) => !!f.rival && f.margen < 0 && f.hasta > f.minimo && f.hasta > f.precio;
// Las demás que se venden a pérdida: qué conviene hacer con cada una. Devuelve null si no es el caso.
function casoDificil(f) {
    const plata = (x) => '$\u00a0' + Math.round(x).toLocaleString('es-AR'), pct = (x) => (Math.round(x * 1000) / 10).toLocaleString('es-AR') + '%';
    if (!(f.stock > 0) || f.margen == null || f.margen >= 0 || seArreglaSubiendo(f)) return null;
    const minimo = Math.ceil(f.minimo), pierde = `Hoy perdés ${plata(-f.margen)} por venta.`, subir = `Subir a ${plata(minimo)}`;
    if (f.minimo > f.precio * PRECIOS_HOY.costoRaro) return { tipo: 'costo', titulo: 'Revisar el costo', texto: `${pierde} Para no perder habría que cobrar ${plata(minimo)}, ${pct(f.minimo / f.precio - 1)} más que hoy. Fijate si el costo está bien cargado` };
    if (!f.rival) return { tipo: 'solo', titulo: subir, texto: `${pierde} No hay precios de hoy para comparar: mirá cómo está en Mercado Libre antes de subir` };
    const encima = f.minimo / f.rival.precio - 1;
    if (encima <= PRECIOS_HOY.parejo) return { tipo: 'parejo', titulo: subir, texto: `${pierde} Con ese precio quedás casi igual que el más barato (${plata(f.rival.precio)})` };
    // Costo con el que se podría igualar al más barato sin perder
    const costo = f.costo + (f.rival.precio - f.minimo) * f.neto, rebaja = 1 - costo / f.costo;
    const pagar = `Para igualar al más barato (${plata(f.rival.precio)}) tendrías que pagarla ${plata(costo)} con IVA, ${pct(rebaja)} menos que hoy`;
    if (rebaja <= PRECIOS_HOY.rebajaPosible) return { tipo: 'comprar', titulo: 'Pedir mejor precio', texto: `${pierde} ${pagar}. Si no, subila a ${plata(minimo)}: quedás ${pct(encima)} más caro` };
    return { tipo: 'dejar', titulo: 'Pensar si reponer', texto: `${pierde} ${pagar}. Es mucho para negociar: quizás convenga vender lo que queda y no reponer` };
}

function preciosParaHoy(filas) {
    // Para la portada no alcanza con una sola publicación que nunca vendió: tiene que ganar el catálogo, vender o haber varias
    const firme = (f) => f.rival.manual || f.rival.gana || f.rival.vendidas > 0 || f.comparados >= PRECIOS_HOY.comparables;
    const vivas = filas.filter(f => f.stock > 0 && f.rival && !f.visto && f.margen != null);
    const orden = (l, valor) => l.sort((a, b) => b.ventas - a.ventas || valor(b) - valor(a));
    // Hoy se vende por debajo del mínimo, y el más barato de los demás está por encima: se puede salir de la pérdida
    const pierden = orden(vivas.filter(seArreglaSubiendo).map(f => ({ ...f, sugerido: Math.ceil(f.minimo) })), f => -f.margen);
    // Si ya gana el catálogo se deja como está: subir puede hacer que lo pierda
    const suben = orden(vivas.filter(f => f.margen >= 0 && f.hasta >= f.precio * (1 + PRECIOS_HOY.subaMinima) && !f.ganaCatalogo && firme(f))
        .map(f => ({ ...f, sugerido: Math.floor(f.hasta), mas: (f.hasta - f.precio) * f.neto })), f => f.mas);
    const bajan = orden(vivas.filter(f => f.bajarA && !f.ganaCatalogo && firme(f)).map(f => ({ ...f, sugerido: Math.round(f.bajarA) })), f => f.quedaria);
    const dificiles = filas.filter(f => !f.visto && casoDificil(f)).length;
    return { pierden, suben, bajan, dificiles };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { preciosParaHoy, casoDificil };

function pintarPreciosHoy(caja, filas, leida) {
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const plata = (x) => (x < -0.5 ? '−' : '') + '$\u00a0' + Math.abs(Math.round(x)).toLocaleString('es-AR');
    const A_LA_VISTA = 3, { pierden, suben, bajan, dificiles } = preciosParaHoy(filas), total = pierden.length + suben.length + bajan.length;
    caja.hidden = !(total + dificiles);
    if (caja.hidden) return;
    const fila = (f, texto) => `<li><div><a href="https://articulo.mercadolibre.com.ar/${esc(f.mla.replace(/^MLA/i, 'MLA-'))}" target="_blank" rel="noopener">${esc(f.desc)}</a>
        <small>${esc(f.sku)} · ${f.ventas} ${f.ventas === 1 ? 'vendida' : 'vendidas'} en 90 días · stock ${f.stock}</small></div>
        <div><b>${plata(f.precio)} → ${plata(f.sugerido)}</b>${f.esKit ? ' cada una' : ''}<small>${texto(f)}</small></div>
        <button type="button" data-sku="${esc(f.sku)}" aria-label="Revisar ${esc(f.sku)} en Competencia ML">Revisar</button></li>`;
    const grupo = (titulo, nota, l, texto) => !l.length ? '' : `<h4>${titulo} <span>${l.length}</span></h4><p>${nota}</p>
        <ul>${l.slice(0, A_LA_VISTA).map(f => fila(f, texto)).join('')}</ul>
        ${l.length > A_LA_VISTA ? `<details><summary>Ver ${l.length - A_LA_VISTA === 1 ? 'la otra' : `las otras ${l.length - A_LA_VISTA}`}</summary><ul>${l.slice(A_LA_VISTA).map(f => fila(f, texto)).join('')}</ul></details>` : ''}`;
    caja.innerHTML = `<h3>${!total ? 'Cubiertas que pierden plata' : total === 1 ? 'Un precio para revisar' : `${total} precios para revisar`}</h3>
        <p>Los cambiás vos en Mercado Libre. Si ya miraste uno, tocá Revisar y tildalo como listo: sale de este aviso hasta que cambie tu precio. Competencia leída: ${esc(leida)}</p>
        ${grupo('Vendés perdiendo plata', 'Con este precio dejás de perder y seguís siendo la opción más barata.', pierden, f => `Hoy perdés ${plata(-f.margen)} por venta. El más barato de los demás está a ${plata(f.rival.precio)}`)}
        ${grupo('Podés subir', 'Seguís siendo la opción más barata.', suben, f => `Ganás ${plata(f.mas)} más por venta. El siguiente está a ${plata(f.rival.precio)}`)}
        ${grupo('Podés bajar', 'Pasás a ser la opción más barata sin perder plata.', bajan, f => `Te quedan ${plata(f.quedaria)} por venta. Hoy te ganan con ${plata(f.rival.precio)}`)}
        ${dificiles ? `<h4>Pierden plata y hay que decidir <span>${dificiles}</span></h4><p>Subir puede dejarte más caro que el resto, o no hay con quién comparar. Cada una dice qué conviene hacer.</p><button type="button" data-ver="dificiles">Ver la lista</button>` : ''}`;
}
