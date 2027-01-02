// Pantalla "Sin ventas": muestra qué publicaciones no venden y qué conviene hacer. No modifica nada.
(function () {
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const n = (x) => Number(x || 0).toLocaleString('es-AR');
    const plata = (x) => x == null ? '—' : '$ ' + Math.round(x).toLocaleString('es-AR');
    const POR_PAGINA = 100;
    let listas = [], cuenta = '', ocupado = false;
    let GRUPOS = {}, filas = [], reglas = {}, grupo = '', visibles = POR_PAGINA, cargada = false;

    const armarGrupos = (r) => ({
        miran: ['La ven y no la compran', `${r.pocasVisitas} visitas o más en 30 días`],
        nadie: ['Casi nadie la ve', `Menos de ${r.pocasVisitas} visitas en 30 días`],
        otra: ['Se vende por otra', 'El mismo SKU vendió en otra publicación'],
        medir: ['Falta medir visitas', 'Se completa en las próximas mañanas'],
        nueva: ['Recién publicada', `Hace menos de ${r.nueva} días`]
    });
    const edad = (d) => d == null ? '—' : d < 60 ? `${d} días` : d < 730 ? `${Math.round(d / 30.4)} meses` : `${(d / 365).toFixed(1).replace('.', ',')} años`;
    const venta = (d) => d == null ? 'Sin ventas registradas' : `Vendió hace ${edad(d)}`;

    function filtradas(sinGrupo) {
        const s = $('sv-stock').value, q = $('sv-buscar').value.trim().toLowerCase(), rango = $('sv-edad').value;
        return filas.filter(f => {
            if (!sinGrupo && grupo && f.grupo !== grupo) return false;
            if (s && s !== (f.origen === 'propio' && !f.stock ? 'cero' : f.origen)) return false;
            // Sin fecha de alta se la toma como vieja, para no esconderla
            if (rango === 'viejas' && f.edad != null && f.edad < reglas.dias) return false;
            if (rango === 'recientes' && !(f.edad != null && f.edad < reglas.dias)) return false;
            return !q || `${f.sku || ''} ${f.titulo || ''} ${f.mla}`.toLowerCase().includes(q);
        });
    }
    function ordenar(l) {
        // Dropshipping no tiene plata parada en stock: queda al final
        const o = $('sv-orden').value, por = { valor: f => f.stock == null ? -1 : (f.precio || 0) * f.stock, visitas: f => f.visitas == null ? -1 : f.visitas, edad: f => f.edad || 0, stock: f => f.stock == null ? -1 : f.stock }[o];
        return [...l].sort((a, b) => por(b) - por(a));
    }
    const link = (f) => `https://articulo.mercadolibre.com.ar/${f.mla.replace(/^MLA/, 'MLA-')}`;

    const cargadas = () => listas.some(l => l.subida);
    const celdaStock = (f) => f.origen === 'propio' ? n(f.stock) + (f.stock ? '' : '<small class="ca-no">Publicada sin stock</small>')
        : `<span class="sv-tenue">${f.origen === 'drop' ? 'Dropshipping' : cargadas() ? 'No figura en tu Excel' : 'Falta subir'}</span>`;
    function pintarListas() {
        $('sv-stock-listas').innerHTML = listas.map(l => `<div><dt>${esc(l.nombre)}</dt><dd>${l.subida ? `${n(l.conStock)} con stock<small>${esc(new Date(l.subida).toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }))}, ${esc(l.archivo)}</small>` : '<span class="sv-tenue">Falta subir</span>'}</dd></div>`).join('');
    }
    function pintar() {
        const base = filtradas(true), cuenta = {};
        base.forEach(f => { cuenta[f.grupo] = (cuenta[f.grupo] || 0) + 1; });
        if (grupo && !cuenta[grupo]) grupo = '';
        $('sv-grupos').innerHTML = [['', 'Todas', 'Sin ventas en 90 días', base.length], ...Object.entries(GRUPOS).filter(([k]) => cuenta[k]).map(([k, [t, s]]) => [k, t, s, cuenta[k]])]
            .map(([k, t, s, c]) => `<button type="button" data-grupo="${k}" aria-pressed="${k === grupo}"><span>${esc(t)}</span><b>${n(c)}</b><small>${esc(s)}</small></button>`).join('');
        const l = ordenar(filtradas());
        $('sv-filas').innerHTML = l.slice(0, visibles).map(f => `<tr>
            <td class="sv-prod"><a href="${esc(link(f))}" target="_blank" rel="noopener">${esc(f.titulo || f.mla)}</a><small>${esc(f.sku || 'Sin SKU')} · ${esc(f.mla)}</small></td>
            <td class="sv-hacer"><strong>${esc(GRUPOS[f.grupo][0])}</strong><ul>${f.hacer.map(h => `<li>${esc(h)}</li>`).join('')}</ul></td>
            <td class="sv-num">${f.visitas == null ? '<span class="sv-tenue">Por medir</span>' : n(f.visitas)}</td>
            <td>${edad(f.edad)}<small>${esc(venta(f.ultimaVenta))}</small></td>
            <td class="sv-num">${plata(f.precio)}<small>${f.promo ? 'En promoción' : 'Sin promoción'}</small></td>
            <td class="sv-num">${celdaStock(f)}</td></tr>`).join('') || '<tr><td colspan="6" class="sv-vacio">No hay publicaciones con estos filtros.</td></tr>';
        $('sv-cantidad').textContent = l.length > visibles ? `Mostrando ${n(visibles)} de ${n(l.length)}` : `${n(l.length)} ${l.length === 1 ? "publicación" : "publicaciones"}`;
        $('sv-mas').hidden = l.length <= visibles;
        $('sv-excel').disabled = !l.length;
    }
    function avisar(texto, conectar) {
        $('sv-contenido').hidden = true; $('sv-aviso').hidden = false;
        $('sv-aviso').innerHTML = `<span>${esc(texto)}</span>${conectar ? '<button type="button">Conectar Mercado Libre</button>' : ''}`;
        if (conectar) $('sv-aviso').querySelector('button').addEventListener('click', () => { if (!window.open('/api/ml/login', 'ml-login', 'width=620,height=760')) location.href = '/api/ml/login'; });
    }
    async function cargar(uid, callado) {
        if (!callado) avisar('Cargando publicaciones…');
        let r, d;
        try {
            r = await fetch('/api/ml/sinventas' + (uid ? '?cuenta=' + encodeURIComponent(uid) : ''), { credentials: 'same-origin', cache: 'no-store' });
            d = await r.json();
        } catch (e) { cargada = false; return avisar('No se pudo cargar la lista. Revisá la conexión y volvé a entrar a esta sección.'); }
        if (r.status === 401) { cargada = false; return avisar('Conectá Mercado Libre para ver las publicaciones sin ventas.', true); }
        if (!r.ok) { cargada = false; return avisar(d.error || 'No se pudo cargar la lista.'); }
        if (!d.activa) return avisar('La actualización diaria todavía no está activada.');
        filas = d.filas.map(v => { const f = Object.fromEntries(d.campos.map((c, i) => [c, v[i]])); f.hacer = f.hacer.map(i => d.textos[i]); return f; });
        listas = d.stockListas || []; cuenta = d.cuenta; pintarListas();
        reglas = d.reglas; GRUPOS = armarGrupos(reglas); grupo = ''; visibles = POR_PAGINA;
        $('sv-cuenta').innerHTML = d.cuentas.map(c => `<option value="${esc(c.uid)}"${c.uid === d.cuenta ? ' selected' : ''}>${esc(c.nick || c.uid)}</option>`).join('');
        $('sv-cuenta-campo').hidden = d.cuentas.length < 2;
        $('sv-aviso').hidden = true; $('sv-contenido').hidden = false;
        pintar();
    }
    function excel() {
        const ws = XLSX.utils.json_to_sheet(ordenar(filtradas()).map(f => ({
            SKU: f.sku || '', Publicación: f.mla, Título: f.titulo, 'Por qué': GRUPOS[f.grupo][0], 'Qué conviene hacer': f.hacer.join('; '),
            'Visitas 30 días': f.visitas == null ? '' : f.visitas, 'Días publicada': f.edad == null ? '' : f.edad, 'Días desde la última venta': f.ultimaVenta == null ? '' : f.ultimaVenta,
            Precio: f.precio, 'En promoción': f.promo ? 'Sí' : 'No', 'Tu stock': f.origen === 'propio' ? f.stock : f.origen === 'drop' ? 'Dropshipping' : 'No figura', Fotos: f.fotos, Link: link(f)
        })));
        ws['!cols'] = [18, 16, 55, 24, 60, 14, 14, 24, 14, 14, 14, 8, 55].map(wch => ({ wch }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Sin ventas');
        XLSX.writeFile(wb, `Sin_ventas_ML_${new Date().toLocaleDateString('sv-SE')}.xlsx`);
    }

    // ---------- stock propio ----------
    // Del Excel del sistema: suma los depósitos (sin ML Full) y separa cubiertas de Lüsqtoff. Lo demás no se guarda.
    function interpretarStock(hoja) {
        const t = (x) => String(x == null ? '' : x).trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        const i = hoja.slice(0, 10).findIndex(r => r.some(c => t(c) === 'SKU') && r.some(c => t(c) === 'CATEGORIA'));
        if (i < 0) return null;
        const cab = Array.from(hoja[i], t), sku = cab.indexOf('SKU'), cat = cab.indexOf('CATEGORIA'), prov = cab.indexOf('PROVEEDOR');
        const depositos = cab.flatMap((c, j) => /^STOCK /.test(c) && !/TOTAL|MINIMO|FULL/.test(c) ? [j] : []);
        if (!depositos.length) return null;
        const r = { cubiertas: [], lusqtoff: [] };
        hoja.slice(i + 1).forEach(f => {
            const k = String(f[sku] == null ? '' : f[sku]).trim(); if (!k) return;
            const tipo = prov >= 0 && /TIENDA TECHNO|LUSQTOFF/.test(t(f[prov])) ? 'lusqtoff' : /RADIAL|TRACTOR/.test(t(f[cat])) ? 'cubiertas' : null;
            if (tipo) r[tipo].push([k, depositos.reduce((s, j) => s + (Number(f[j]) || 0), 0)]);
        });
        return r;
    }
    async function enviarStock(stockPropio) {
        const cuerpo = await new Response(new Blob([JSON.stringify({ stockPropio })]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
        const r = await fetch('/api/ml/listas', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: cuerpo });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'No se pudo guardar. Probá de nuevo.');
        return d;
    }
    async function subirStock(archivos) {
        if (ocupado || !archivos.length) return;
        ocupado = true; $('sv-stock-elegir').disabled = true;
        const lineas = [], decir = (x) => { $('sv-stock-progreso').innerHTML = [...lineas, ...(x ? [x] : [])].map(t => `<li>${esc(t)}</li>`).join(''); };
        for (const a of archivos) {
            decir(`Leyendo ${a.name}…`);
            await new Promise(r => setTimeout(r, 30));
            try {
                const wb = (window.__XLSX_READ__ || XLSX).read(new Uint8Array(await a.arrayBuffer()), { type: 'array' });
                const s = interpretarStock(XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' }));
                const hay = s ? Object.keys(s).filter(k => s[k].length) : [];
                if (!hay.length) { lineas.push(`${a.name}: no encontré cubiertas ni Lüsqtoff. No se cambió nada.`); continue; }
                for (const k of hay) {
                    const d = await enviarStock({ lista: k, archivo: a.name, filas: s[k] });
                    lineas.push(`${listas.find(l => l.id === k).nombre}: ${n(d.guardada)} códigos, ${n(d.conStock)} con stock.`);
                }
            } catch (e) { lineas.push(`${a.name}: ${e.message}`); }
        }
        decir('Actualizando la lista…');
        await cargar(cuenta, true);
        decir(); ocupado = false; $('sv-stock-elegir').disabled = false; $('sv-stock-archivos').value = '';
    }
    $('sv-stock-elegir').addEventListener('click', () => $('sv-stock-archivos').click());
    $('sv-stock-archivos').addEventListener('change', (e) => subirStock([...e.target.files]));

    const refiltrar = () => { visibles = POR_PAGINA; pintar(); };
    let demora;
    $('sv-buscar').addEventListener('input', () => { clearTimeout(demora); demora = setTimeout(refiltrar, 200); });
    ['sv-stock', 'sv-edad', 'sv-orden'].forEach(id => $(id).addEventListener('change', refiltrar));
    $('sv-cuenta').addEventListener('change', (e) => cargar(e.target.value));
    $('sv-grupos').addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        grupo = b.dataset.grupo; refiltrar();
        const nuevo = $('sv-grupos').querySelector('[aria-pressed="true"]'); if (nuevo) nuevo.focus();
    });
    $('sv-mas').addEventListener('click', () => { visibles += POR_PAGINA; pintar(); });
    $('sv-excel').addEventListener('click', excel);
    const alEntrar = () => { if (!cargada && $('tab-sinventas').classList.contains('active')) { cargada = true; cargar(); } };
    document.addEventListener('seccion', alEntrar);
    window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.tipo === 'ml-login' && e.data.ok) { cargada = false; alEntrar(); } });
    alEntrar();
})();
