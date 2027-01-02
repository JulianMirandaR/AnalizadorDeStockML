// Inicio: corregir un precio raro eligiendo el margen. Muestra la cuenta y recién cambia Mercado Libre al confirmar.
const CLAVE_MARGEN = 'corregir_precio_margen';
const numeroEscrito = (t) => { const n = Number(String(t).replace(/[$%\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')); return String(t).trim() && Number.isFinite(n) ? n : null; };

// p: el aviso { mla, precio, ref, titulo }; margen (opcional): con cuál empezar. li: su fila. boton: el que la abrió.
function abrirCorreccion(li, p, boton) {
    const abierta = li.querySelector('.corr');
    if (abierta) { abierta.remove(); boton.textContent = 'Corregir precio'; return; }
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
    const plata = (x) => '$\u00a0' + Math.round(x).toLocaleString('es-AR');
    let guardado = null; try { guardado = localStorage.getItem(CLAVE_MARGEN); } catch (e) { /* sin permiso */ }
    const caja = document.createElement('div'); caja.className = 'corr';
    caja.innerHTML = `<div><label>Cuánto querés ganar sobre el costo (%)<input type="text" inputmode="decimal" data-margen value="${esc(p.margen != null ? String(p.margen).replace('.', ',') : guardado || '30')}"></label>
            <div class="corr-rapidos">${[10, 20, 30, 50].map(x => `<button type="button" data-rapido="${x}">${x}%</button>`).join('')}</div>
            <label>Costo con IVA de todo lo que incluye<input type="text" inputmode="decimal" data-costo placeholder="Buscando…"></label><small data-origen></small></div>
        <div data-cuenta aria-live="polite"></div>`;
    li.append(caja); boton.textContent = 'Cerrar';
    const $ = (s) => caja.querySelector(s), cuenta = $('[data-cuenta]'), inMargen = $('[data-margen]'), inCosto = $('[data-costo]');
    let costoManual = false, turno = 0, espera, actual = null, margen = null, costo = null;

    async function calcular() {
        const mio = ++turno; actual = null;
        margen = numeroEscrito(inMargen.value); costo = costoManual ? numeroEscrito(inCosto.value) : null;
        if (margen == null || margen < 0 || margen > 300) { cuenta.innerHTML = '<p class="corr-error">Escribí un margen entre 0 y 300.</p>'; return; }
        if (costoManual && !(costo > 0)) { cuenta.innerHTML = '<p class="corr-error">Escribí el costo con IVA.</p>'; return; }
        cuenta.innerHTML = '<p>Calculando con los cargos de Mercado Libre…</p>';
        let r, d;
        try {
            r = await fetch('/api/ml/listas?' + new URLSearchParams({ precio: p.mla, margen: String(margen / 100), ...(costo ? { costo: String(costo) } : {}) }), { credentials: 'same-origin', cache: 'no-store' });
            d = await r.json();
        } catch (e) { r = { ok: false }; d = {}; }
        if (mio !== turno) return;   // ya se pidió otra cuenta
        if (!r.ok) { cuenta.innerHTML = `<p class="corr-error">${esc(d.error || 'No se pudo calcular. Probá de nuevo.')}</p>`; return; }
        if (!costoManual) {
            inCosto.value = d.costo ? Math.round(d.costo).toLocaleString('es-AR') : ''; inCosto.placeholder = 'Escribí el costo';
            $('[data-origen]').textContent = d.costo ? `Sale de tus listas${d.detalle ? `: ${d.detalle}` : ''}${d.cant > 1 ? `, por ${d.cant} unidades` : ''}. Si no es este producto, cambialo.` : 'No está en tus listas: escribilo para hacer la cuenta.';
        }
        if (d.falta) { cuenta.innerHTML = '<p>Falta el costo para calcular el precio.</p>'; return; }
        pintar(d);
    }
    function pintar(d) {
        const avisos = [], lejos = p.ref > 0 ? Math.max(d.precio / p.ref, p.ref / d.precio) : 1;
        if (d.otro) avisos.push(`${d.duda}. Revisá el SKU: este costo puede ser de otro producto.`);
        else if (d.duda) avisos.push('El costo es dudoso: puede ser por unidad y la publicación traer varias. Revisalo.');
        if (lejos > 2.5) avisos.push(`Queda lejos de lo habitual (${plata(p.ref)}). Fijate si el costo es por todo lo que incluye la publicación.`);
        if (d.promo) avisos.push('Tiene una promoción activa: sacala en Mercado Libre para poder corregir el precio.');
        const fila = (t, x, c = '') => `<dt class="${c}">${t}</dt><dd class="${c}">${x}</dd>`;
        cuenta.innerHTML = `<dl>${fila('Precio nuevo', plata(d.precio), 'total')}${fila('Comisión de Mercado Libre', '−' + plata(d.comision + d.fijo))}${fila('Impuestos y cupones', '−' + plata(d.impuestos))}${fila('Envío', d.envio ? '−' + plata(d.envio) : 'lo paga el comprador')}
            ${fila('Recibís', plata(d.recibimos), 'total')}${fila('Costo con IVA', '−' + plata(d.costo))}${fila('Ganás', `${plata(d.ganancia)} (${(d.margen * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 })}%)`, 'total')}</dl>
            ${avisos.map(a => `<p class="corr-aviso">${esc(a)}</p>`).join('')}
            ${CUENTA.varias() ? `<p>Se cambia solo en la cuenta ${esc(CUENTA.nombre())}.</p>` : ''}
            <div class="corr-pie"><button type="button" class="principal" data-aplicar ${d.promo ? 'disabled' : ''}>Cambiar de ${plata(d.actual)} a ${plata(d.precio)}</button></div>`;
        actual = d;
    }
    async function aplicar(b) {
        const d = actual; if (!d) return;
        const campos = caja.querySelectorAll('input, button'); campos.forEach(x => { x.disabled = true; }); b.textContent = 'Cambiando en Mercado Libre…';
        let r, x;
        try {
            const cuerpo = await new Response(new Blob([JSON.stringify({ precio: { mla: p.mla, margen: margen / 100, costo, visto: { actual: d.actual, precio: d.precio } } })]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
            r = await fetch('/api/ml/listas', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: cuerpo });
            x = await r.json();
        } catch (e) { r = { ok: false }; x = { error: 'Se cortó la conexión. Fijate en Mercado Libre si el precio cambió antes de volver a aplicar.' }; }
        if (!r.ok || !x.aplicado) {
            campos.forEach(y => { y.disabled = false; }); actual = null;
            cuenta.innerHTML = `<p class="corr-error">${esc(x.error || 'No se pudo cambiar el precio.')}</p><div class="corr-pie"><button type="button" data-otra>Volver a calcular</button></div>`;
            return;
        }
        if (p.margen == null) try { localStorage.setItem(CLAVE_MARGEN, String(margen).replace('.', ',')); } catch (e) { /* sin permiso */ }
        p.precio = x.precio; p.corregido = true;
        caja.remove(); boton.textContent = 'Corregir precio';
        li.children[1].innerHTML = `<b>${plata(x.precio)}</b><small class="corr-listo">Listo, ya está en Mercado Libre. Antes: ${plata(x.antes)}</small>`;
        const ok = li.querySelector('[data-ok]'); if (ok) ok.remove();
    }
    const enUnRato = () => { actual = null; turno++; const b = $('[data-aplicar]'); if (b) b.disabled = true; clearTimeout(espera); espera = setTimeout(calcular, 500); };
    inMargen.addEventListener('input', enUnRato);
    inCosto.addEventListener('input', () => { costoManual = true; $('[data-origen]').textContent = 'Costo escrito por vos, solo para esta cuenta.'; enUnRato(); });
    caja.addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        e.stopPropagation();
        if (b.dataset.rapido) { inMargen.value = b.dataset.rapido; clearTimeout(espera); calcular(); }
        else if ('otra' in b.dataset) calcular();
        else if ('aplicar' in b.dataset) aplicar(b);
    });
    calcular();
}
if (typeof module !== 'undefined') module.exports = { numeroEscrito };
