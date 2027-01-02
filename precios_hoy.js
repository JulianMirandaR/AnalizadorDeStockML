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
const escHoy = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plataHoy = (x) => (x < -0.5 ? '−' : '') + '$\u00a0' + Math.abs(Math.round(x)).toLocaleString('es-AR');

// "215/50R17 P SPORT 2 95W" → { medida: '215/50 R17', resto: 'P SPORT 2 95W' }. Sin medida reconocible, medida: null.
function partirMedida(desc) {
    const t = String(desc || ''), m = t.match(/\b(?:LT)?(\d{3})\s*\/\s*(\d{2})\s*Z?R\s*(\d{2})(C?)(?!\d)/i);
    return m ? { medida: `${m[1]}/${m[2]} R${m[3]}${m[4].toUpperCase()}`, resto: (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim() } : { medida: null, resto: t.trim() };
}
// La cubierta con la medida en grande. nota: una línea más, ya lista para mostrar
function productoHtml(desc, nota = '') {
    const { medida, resto } = partirMedida(desc);
    return `<div class="prod">${medida ? `<div class="med">${medida}</div><small>${escHoy(resto)}</small>` : `<div class="rep">${escHoy(resto)}</div>`}${nota ? `<small>${nota}</small>` : ''}</div>`;
}
// Una línea con los precios de los demás (círculos) y el propio (barra)
function reglaHtml(propio, otros) {
    if (!otros.length) return '';
    const a = Math.min(propio, ...otros), b = Math.max(propio, ...otros), x = (v) => (3 + 94 * (v - a) / (b - a || 1)).toFixed(1), n = otros.filter(v => v < propio).length, igual = !n && otros.includes(propio);
    return `<div class="regla" aria-hidden="true">${otros.map(v => `<i style="left:${x(v)}%"></i>`).join('')}<i class="yo" style="left:${x(propio)}%"></i></div><small class="chico">${n ? `${n} más ${n === 1 ? 'barato' : 'baratos'}, desde ${plataHoy(a)}` : igual ? 'Igual que el más barato' : `Sos el más barato. Sigue ${plataHoy(Math.min(...otros))}`}</small>`;
}
if (typeof module !== 'undefined' && module.exports) module.exports = { preciosParaHoy, casoDificil, partirMedida, reglaHtml };

let grupoHoy = null, hoyEntero = false;
// Devuelve cuántas cubiertas tienen un precio para cambiar
function pintarPreciosHoy(caja, filas, leida) {
    const A_LA_VISTA = 6, { pierden, suben, bajan } = preciosParaHoy(filas);
    const decidir = filas.filter(f => !f.visto).map(f => ({ ...f, caso: casoDificil(f) })).filter(f => f.caso).sort((a, b) => b.ventas - a.ventas || b.stock - a.stock);
    const G = [
        ['pierden', 'Perdés plata', pierden, 'Con el precio nuevo dejás de perder y seguís siendo la opción más barata.', f => `<span class="t-mal">Hoy perdés ${plataHoy(-f.margen)} por venta.</span> El siguiente está a ${plataHoy(f.rival.precio)}`],
        ['suben', 'Podés subir', suben, 'Ganás más por venta y seguís siendo la opción más barata.', f => `<span class="t-bien">Ganás ${plataHoy(f.mas)} más por venta.</span> El siguiente está a ${plataHoy(f.rival.precio)}`],
        ['bajan', 'Podés bajar', bajan, 'Pasás a ser la opción más barata sin perder plata.', f => `Hoy te ganan con ${plataHoy(f.rival.precio)}. Te quedarían ${plataHoy(f.quedaria)} por venta`],
        ['decidir', 'Hay que decidir', decidir, 'Pierden plata, pero subir puede dejarte más caro que el resto o no hay con quién comparar.', null]
    ];
    const total = pierden.length + suben.length + bajan.length, conAlgo = G.filter(g => g[2].length);
    caja.hidden = false;
    const cab = '<div class="cab"><h2>Competencia</h2><a href="#competencia">Ver todas las cubiertas</a></div>';
    if (!conAlgo.length) { caja.innerHTML = `${cab}<p class="ini-nota">No hay precios para tocar hoy. Competencia leída: ${escHoy(leida)}</p>`; return 0; }
    if (!conAlgo.some(g => g[0] === grupoHoy)) { grupoHoy = conAlgo[0][0]; hoyEntero = false; }
    const [clave, , lista, nota, texto] = G.find(g => g[0] === grupoHoy), visibles = hoyEntero ? lista : lista.slice(0, A_LA_VISTA), faltan = lista.length - visibles.length;
    const fila = (f) => `<div class="hoy-fila${texto ? '' : ' decidir'}">${productoHtml(f.desc, `SKU ${escHoy(f.sku)}, ${f.ventas || 0} ${f.ventas === 1 ? 'vendida' : 'vendidas'} en 90 días, stock ${f.stock}`)}
        <div class="hoy-num"><small>Hoy${f.esKit ? ', cada una' : ''}</small>${plataHoy(f.precio)}</div>
        ${texto ? `<div class="hoy-num"><small>Poné</small><b>${plataHoy(f.sugerido)}</b></div><div class="txt">${texto(f)}</div>` : `<div class="txt"><b>${escHoy(f.caso.titulo)}</b><small class="chico">${escHoy(f.caso.texto)}</small></div>`}
        <button type="button" class="bot" data-sku="${escHoy(f.sku)}" aria-label="Revisar ${escHoy(f.sku)} en Competencia">Revisar</button></div>`;
    caja.innerHTML = `${cab}<div class="sv-grupos" role="group" aria-label="Qué conviene hacer">${conAlgo.map(([k, t, l]) => `<button type="button" data-hoy="${k}" aria-pressed="${k === clave}"><span>${t}</span><b>${l.length}</b></button>`).join('')}</div>
        <p class="ini-nota">${nota} Si ya miraste una, tildala como lista en Competencia y sale de acá hasta que cambie tu precio.</p>${visibles.map(fila).join('')}
        ${faltan > 0 ? `<button type="button" class="bot" data-mas>${faltan === 1 ? 'Ver la otra' : `Ver las otras ${faltan}`}</button>` : ''}`;
    caja.querySelectorAll('[data-hoy], [data-mas]').forEach(b => b.addEventListener('click', () => {
        if (b.dataset.hoy) { grupoHoy = b.dataset.hoy; hoyEntero = false; } else hoyEntero = true;
        pintarPreciosHoy(caja, filas, leida);
        const foco = caja.querySelector('[data-hoy][aria-pressed="true"]'); if (foco && b.dataset.hoy) foco.focus();
    }));
    return total;
}
