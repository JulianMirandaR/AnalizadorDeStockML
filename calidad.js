// Pantalla "Calidad": puntaje de Mercado Libre y qué mejorar en cada publicación. No modifica nada.
(function () {
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const n = (x) => Number(x || 0).toLocaleString('es-AR');
    const plata = (x) => x == null ? '—' : (x < 0 ? '−' : '') + '$ ' + Math.abs(Math.round(x)).toLocaleString('es-AR');
    const POR_PAGINA = 100, POCO = 0.1, BAJO = 80;
    // [nombre, explicación, qué hacer, urgente]
    const MEJORAS = {
        fotos: ['Faltan fotos', 'ML pide 3 como mínimo', 'Agregar fotos: ML pide 3 como mínimo', true],
        ficha: ['Ficha incompleta', 'Características sin cargar', 'Completar las características principales', true],
        vehiculos: ['Sin vehículos', 'No dice para qué autos sirve', 'Indicar con qué vehículos es compatible', true],
        promo: ['Sin promoción', 'Podría sumarse a una', 'Sumarla a una promoción', true],
        cuotas: ['Sin cuotas', 'Podría ofrecer cuotas', 'Ofrecer cuotas', true],
        video: ['Sin video', 'Vertical, de hasta 1 minuto', 'Agregar un video vertical de hasta 1 minuto', false],
        flex: ['Envío en el día', 'Falta stock o activar Flex', 'Cargar stock en un depósito con Flex o activar Flex', false],
        mayorista: ['Precio por cantidad', 'Sin precios mayoristas', 'Agregar precios por cantidad', false],
        otra: ['Otras', 'Otra mejora que pide ML', 'Ver la mejora que pide ML en la publicación', false]
    };
    let filas = [], grupo = '', visibles = POR_PAGINA, cargada = false;
    const link = (f) => `https://articulo.mercadolibre.com.ar/${f.mla.replace(/^MLA/, 'MLA-')}`;
    const editar = (f) => `https://www.mercadolibre.com.ar/publicaciones/${f.mla}/modificar`;
    // Promociones y cuotas salen de la ganancia: no se aconsejan donde ya queda poco o nada
    const noConviene = (f, k) => (k === 'promo' || k === 'cuotas') && f.queda != null && f.queda < f.precio * POCO;
    const conviene = (f) => (f.faltan || []).filter(k => !noConviene(f, k));
    const urgentes = (f) => conviene(f).filter(k => MEJORAS[k][3]);
    const GRUPOS = {
        importante: ['Conviene mejorar', 'Tiene algo importante para hacer', f => urgentes(f).length > 0],
        bajo: ['Puntaje bajo', `Menos de ${BAJO} de 100`, f => f.calidad != null && f.calidad < BAJO],
        ...Object.fromEntries(Object.entries(MEJORAS).map(([k, m]) => [k, [m[0], m[1], f => conviene(f).includes(k)]])),
        medir: ['Falta medir', 'Se completa en las próximas revisiones', f => f.calidad == null]
    };

    function filtradas(sinGrupo) {
        const q = $('ca-buscar').value.trim().toLowerCase(), stock = $('ca-stock').value;
        return filas.filter(f => (sinGrupo || !grupo || GRUPOS[grupo][2](f)) && (!stock || f.stock > 0) && (!q || `${f.sku || ''} ${f.titulo || ''} ${f.mla}`.toLowerCase().includes(q)));
    }
    function ordenar(l) {
        const v = (f) => f.visitas == null ? -1 : f.visitas, c = (f) => f.calidad == null ? 101 : f.calidad;
        const o = $('ca-orden').value;
        // Por defecto, primero donde una mejora rinde más: las que se venden y las que la gente mira
        return [...l].sort((a, b) => o === 'puntaje' ? c(a) - c(b) || b.vendidas - a.vendidas : o === 'visitas' ? v(b) - v(a) : b.vendidas - a.vendidas || v(b) - v(a) || c(a) - c(b));
    }
    const lista = (f) => {
        if (f.calidad == null) return '<span class="sv-tenue">Falta medir</span>';
        const si = conviene(f).map(k => `<li${MEJORAS[k][3] ? '' : ' class="ca-menor"'}>${esc(MEJORAS[k][2])}</li>`).join('');
        const no = f.faltan.filter(k => noConviene(f, k)).map(k => k === 'promo' ? 'promoción' : 'cuotas');
        return `${si ? `<ul>${si}</ul>` : no.length ? '' : '<span class="sv-tenue">Nada pendiente</span>'}${no.length ? `<small class="ca-no">ML pide ${no.join(' y ')}, pero no conviene: ${f.queda < 0 ? 'ya pierde plata' : 'queda poca ganancia'}</small>` : ''}`;
    };
    function pintar() {
        const base = filtradas(true), c = Object.fromEntries(Object.entries(GRUPOS).map(([k, g]) => [k, base.filter(g[2]).length]));
        if (grupo && !c[grupo]) grupo = '';
        $('ca-grupos').innerHTML = [['', 'Todas', 'Publicaciones activas', base.length], ...Object.keys(GRUPOS).filter(k => c[k]).map(k => [k, GRUPOS[k][0], GRUPOS[k][1], c[k]])]
            .map(([k, t, s, x]) => `<button type="button" data-grupo="${k}" aria-pressed="${k === grupo}"><span>${esc(t)}</span><b>${n(x)}</b><small>${esc(s)}</small></button>`).join('');
        const l = ordenar(filtradas());
        $('ca-filas').innerHTML = l.slice(0, visibles).map(f => `<tr>
            <td class="sv-prod"><a href="${esc(link(f))}" target="_blank" rel="noopener">${esc(f.titulo || f.mla)}</a><small>${esc(f.sku || 'Sin SKU')} · ${esc(f.mla)}</small></td>
            <td class="sv-num${f.calidad != null && f.calidad < BAJO ? ' co-mal' : ''}">${f.calidad == null ? '—' : n(f.calidad)}</td>
            <td class="sv-hacer">${lista(f)}<a class="ca-ir" href="${esc(editar(f))}" target="_blank" rel="noopener" aria-label="Modificar ${esc(f.mla)} en Mercado Libre (se abre en otra pestaña)">Modificar en Mercado Libre</a></td>
            <td class="sv-num">${n(f.vendidas)}</td>
            <td class="sv-num">${f.visitas == null ? '—' : n(f.visitas)}</td>
            <td class="sv-num${f.queda < 0 ? ' co-mal' : ''}">${plata(f.queda)}</td>
            <td class="sv-num">${n(f.stock)}</td></tr>`).join('') || '<tr><td colspan="7" class="sv-vacio">No hay publicaciones con estos filtros.</td></tr>';
        $('ca-cantidad').textContent = l.length > visibles ? `Mostrando ${n(visibles)} de ${n(l.length)}` : `${n(l.length)} ${l.length === 1 ? 'publicación' : 'publicaciones'}`;
        $('ca-mas').hidden = l.length <= visibles;
        $('ca-excel').disabled = !l.length;
    }
    function avisar(texto, conectar) {
        $('ca-contenido').hidden = true; $('ca-aviso').hidden = false;
        $('ca-aviso').innerHTML = `<span>${esc(texto)}</span>${conectar ? '<button type="button">Conectar Mercado Libre</button><button type="button" data-otro-navegador>Entrar con un código</button>' : ''}`;
        if (conectar) $('ca-aviso').querySelector('button').addEventListener('click', () => { if (!window.open('/api/ml/login', 'ml-login', 'width=620,height=760')) location.href = '/api/ml/login'; });
    }
    async function cargar(uid) {
        avisar('Cargando calidad…');
        let r, d;
        try {
            r = await fetch('/api/ml/sinventas?ver=calidad' + (uid ? '&cuenta=' + encodeURIComponent(uid) : ''), { credentials: 'same-origin', cache: 'no-store' });
            d = await r.json();
        } catch (e) { cargada = false; return avisar('No se pudo cargar la calidad. Revisá la conexión y volvé a entrar a esta sección.'); }
        if (r.status === 401) { cargada = false; return avisar('Conectá Mercado Libre para ver la calidad de tus publicaciones.', true); }
        if (!r.ok) { cargada = false; return avisar(d.error || 'No se pudo cargar la calidad.'); }
        if (!d.activa) return avisar('La actualización diaria todavía no está activada.');
        filas = d.filas.map(v => Object.fromEntries(d.campos.map((c, i) => [c, v[i]])));
        grupo = filas.some(GRUPOS.importante[2]) ? 'importante' : ''; visibles = POR_PAGINA;
        $('ca-cuenta').innerHTML = d.cuentas.map(c => `<option value="${esc(c.uid)}"${c.uid === d.cuenta ? ' selected' : ''}>${esc(c.nick || c.uid)}</option>`).join('');
        $('ca-cuenta-campo').hidden = d.cuentas.length < 2;
        $('ca-aviso').hidden = true; $('ca-contenido').hidden = false;
        pintar();
    }
    function excel() {
        const ws = XLSX.utils.json_to_sheet(ordenar(filtradas()).map(f => ({
            SKU: f.sku || '', Publicación: f.mla, Título: f.titulo, Puntaje: f.calidad ?? '', 'Qué mejorar': conviene(f).map(k => MEJORAS[k][2]).join('; '),
            'Pide ML, pero no conviene': (f.faltan || []).filter(k => noConviene(f, k)).map(k => MEJORAS[k][2]).join('; '),
            'Vendidas 90 días': f.vendidas, 'Visitas 30 días': f.visitas ?? '', Precio: f.precio, 'Te queda': f.queda ?? '', Stock: f.stock, Link: link(f), Modificar: editar(f)
        })));
        ws['!cols'] = [20, 16, 55, 10, 70, 40, 14, 14, 14, 14, 8, 55, 62].map(wch => ({ wch }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Calidad');
        XLSX.writeFile(wb, `Calidad_ML_${new Date().toLocaleDateString('sv-SE')}.xlsx`);
    }

    const refiltrar = () => { visibles = POR_PAGINA; pintar(); };
    let demora;
    $('ca-buscar').addEventListener('input', () => { clearTimeout(demora); demora = setTimeout(refiltrar, 200); });
    ['ca-stock', 'ca-orden'].forEach(id => $(id).addEventListener('change', refiltrar));
    $('ca-cuenta').addEventListener('change', (e) => cargar(e.target.value));
    $('ca-grupos').addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        grupo = b.dataset.grupo; refiltrar();
        const nuevo = $('ca-grupos').querySelector('[aria-pressed="true"]'); if (nuevo) nuevo.focus();
    });
    $('ca-mas').addEventListener('click', () => { visibles += POR_PAGINA; pintar(); });
    $('ca-excel').addEventListener('click', excel);
    const alEntrar = () => { if (!cargada && $('tab-calidad').classList.contains('active')) { cargada = true; cargar(); } };
    document.addEventListener('seccion', alEntrar);
    window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.tipo === 'ml-login' && e.data.ok) { cargada = false; alEntrar(); } });
    alEntrar();
})();
