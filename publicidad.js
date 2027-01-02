// Pantalla "Product Ads": gasto y resultado de campañas y anuncios, y qué conviene hacer. No modifica nada.
// Compara el precio que cubre la publicidad con lo que cobran otros vendedores (los cargados a mano en Competencia ML).
// lugar: true si al menos la mitad de los vendedores está a ese precio o más caro.
function compararCompetencia(sugerido, lista, ahora) {
    const DIAS = 15, porVendedor = new Map();
    let fecha = '';
    (Array.isArray(lista) ? lista : []).forEach(x => {
        const dia = String(x && x.fecha || '').slice(0, 10), edad = (ahora - new Date(dia + 'T00:00:00')) / 864e5;
        if (!(x && x.precio > 0) || !(edad >= -1 && edad <= DIAS)) return;
        const v = x.vendedor || x.mla || x.id;
        if (!porVendedor.has(v) || x.precio < porVendedor.get(v)) porVendedor.set(v, x.precio);
        if (!fecha || dia < fecha) fecha = dia;
    });
    const precios = [...porVendedor.values()].sort((a, b) => a - b);
    if (!precios.length) return null;
    return { desde: precios[0], vendedores: precios.length, fecha, lugar: sugerido ? precios.filter(p => p >= sugerido).length * 2 >= precios.length : null };
}
// Lo mismo con los precios que leyó la revisión de la mañana: comp = { fecha, precios: [[precio, publicación si gana el catálogo]] }
function resumirCompetencia(sugerido, comp, esNuestra) {
    const precios = ((comp && comp.precios) || []).filter(([precio, mla]) => !esNuestra(precio, mla)).map(p => p[0]);
    if (!precios.length) return null;
    return { desde: Math.min(...precios), vendedores: precios.length, fecha: comp.fecha, lugar: sugerido ? precios.filter(p => p >= sugerido).length * 2 >= precios.length : null };
}
// La cuenta secundaria todavía no está conectada: sus publicaciones se reconocen por el Excel que se subió en
// Competencia ML (por número, o por misma medida y precio), para no compararnos con nosotros mismos.
function filtroOtraCuenta(otra) {
    const medida = (t) => { const m = String(t || '').match(/(\d{3})\s*[/\s]\s*(\d{2})\s*[/\s]?\s*Z?R?\s*-?\s*(\d{2})(?!\d)/i); return m ? m.slice(1).join('/') : null; };
    const ids = new Set(otra.map(p => String(p.mla).toUpperCase())), precios = new Set(otra.map(p => medida(p.title) + '|' + Math.round(p.precio)));
    return (titulo) => { const m = medida(titulo); return (precio, mla) => !!(mla && ids.has(mla)) || !!(m && precios.has(m + '|' + Math.round(precio))); };
}
// Aviso de Inicio: anuncios que gastaron, pierden y tienen algo para hacer, del que más pierde al que menos.
function anunciosQuePierden(filas) {
    const l = filas.filter(f => ['subir', 'sacar', 'precio', 'mover'].includes(f.grupo) && f.gasto > 0 && f.resultado < -0.5).sort((a, b) => a.resultado - b.resultado);
    return { lista: l, pierden: -l.reduce((s, f) => s + f.resultado, 0) };
}
if (typeof module !== 'undefined' && module.exports) module.exports = { compararCompetencia, resumirCompetencia, filtroOtraCuenta, anunciosQuePierden };

if (typeof document !== 'undefined') (function () {
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const n = (x) => Number(x || 0).toLocaleString('es-AR');
    const plata = (x) => x == null ? '—' : (x < -0.5 ? '−' : '') + '$ ' + Math.abs(Math.round(x)).toLocaleString('es-AR');
    const pct = (x) => x == null ? '—' : (x < 0 ? '−' : '') + Math.abs(x).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%';
    const mal = (x) => x != null && x < 0 ? ' co-mal' : '';
    const fecha = (f) => f ? f.split('-').reverse().slice(0, 2).map(Number).join('/') : '';
    const POR_PAGINA = 100;
    const GRUPOS = {
        subir: ['Subir precio', 'La competencia está más cara'],
        sacar: ['Sacar', 'Gastan más de lo que dejan'],
        precio: ['Subir o sacar', 'Falta ver la competencia'],
        mover: ['Mover', 'Van mejor en otra campaña'],
        agregar: ['Agregar', 'Se venden y tienen margen'],
        bien: ['Dejar', 'Venden y cubren el anuncio'],
        esperar: ['Esperar', 'Falta información o van bien'],
        sincosto: ['Sin costo', 'Cargá el costo para decidir'],
        detenido: ['Detenidos', 'No están gastando ahora']
    };
    let filas = [], campanas = [], grupo = '', visibles = POR_PAGINA, cargada = false, verTodos = false;
    const link = (f) => `https://articulo.mercadolibre.com.ar/${f.mla.replace(/^MLA/, 'MLA-')}`;

    // La comparación viene de la revisión de la mañana. Si no hay, se usa lo cargado a mano en este navegador
    // (por SKU y por unidad: no sirve para los kits).
    function sumarCompetencia(filas) {
        let datos = {}, otra = [];
        try { otra = JSON.parse(localStorage.getItem('competenciaML.datos.v1')).pub2.datos || []; } catch (e) { /* sin Excel de la otra cuenta */ }
        const nuestra = filtroOtraCuenta(otra);
        try { datos = JSON.parse(localStorage.getItem('competenciaML.v1')) || {}; } catch (e) { /* sin datos */ }
        filas.forEach(f => {
            f.comp = resumirCompetencia(f.sugerido, f.comp, nuestra(f.titulo)) || (f.sku && !(f.cant > 1) && Object.hasOwn(datos, f.sku) ? compararCompetencia(f.sugerido, datos[f.sku], new Date()) : null);
            if (f.grupo !== 'precio' || !f.comp) return;
            const porque = f.hacer.slice(f.hacer.indexOf(': ') + 2), sube = `${plata(f.sugerido)} (+${pct(100 * (f.sugerido / f.precio - 1))})`;
            f.grupo = f.comp.lugar ? 'subir' : 'sacar';
            f.hacer = f.comp.lugar ? `Subirla a ${sube}: ${porque}` : `Sacarla: ${porque}. Para cubrirlo tendría que costar ${sube} y la mayoría vende más barato`;
        });
    }
    function desarmar(d) {
        const l = d.filas.map(v => Object.fromEntries(d.campos.map((c, i) => [c, v[i]])));
        sumarCompetencia(l);
        anunciosQuePierden(l).lista.forEach(f => { f.pierde = true; });
        return l;
    }
    function filtradas(sinGrupo) {
        const q = $('pa-buscar').value.trim().toLowerCase(), c = $('pa-campana').value;
        return filas.filter(f => (sinGrupo || !grupo || (grupo === 'pierden' ? f.pierde : f.grupo === grupo)) && (!c || f.campana === c || f.destino === c) && (!q || `${f.sku || ''} ${f.titulo || ''} ${f.mla}`.toLowerCase().includes(q)));
    }
    function ordenar(l) {
        const o = $('pa-orden').value;
        // Lo más importante: donde más plata se pierde. "Agregar" ya viene ordenado por lo que puede rendir.
        if (o !== 'resultado') return [...l].sort((a, b) => b[o] - a[o]);
        const peso = (f) => f.resultado == null ? -f.gasto : f.resultado;
        return grupo === 'agregar' ? l : [...l].sort((a, b) => peso(a) - peso(b));
    }
    function pintarCampanas(d) {
        const act = filas.filter(f => f.grupo !== 'detenido' && f.resultado != null), res = act.reduce((s, f) => s + f.resultado, 0), g = act.reduce((s, f) => s + f.gasto, 0);
        const total = campanas.reduce((s, c) => s + c.gasto, 0);
        $('pa-total').innerHTML = `Del ${fecha(d.desde)} al ${fecha(d.hasta)} gastaste <b>${plata(total)}</b> en publicidad.`
            + (act.length ? ` Los anuncios que siguen activos y tienen costo gastaron ${plata(g)} y ${res < 0 ? `<b class="co-mal">perdieron ${plata(-res)}</b>` : `<b>dejaron ${plata(res)}</b>`}.` : '');
        $('pa-campanas').innerHTML = campanas.map(c => `<tr>
            <td class="sv-prod">${esc(c.nombre)}${c.estado === 'active' ? '' : '<small>Pausada</small>'}</td>
            <td class="sv-num">${n(c.anuncios)}</td><td class="sv-num">${plata(c.gasto)}</td><td class="sv-num">${plata(c.venta)}</td>
            <td class="sv-num">${pct(c.objetivo)}</td><td class="sv-num">${pct(c.acos)}</td><td class="sv-num${mal(c.margen)}">${pct(c.margen)}</td>
            <td class="sv-num${mal(c.resultado)}">${plata(c.resultado)}${c.resultado == null ? '' : c.medido > 1.02 ? '<small>incluye gasto en otra campaña</small>' : c.medido < 0.95 ? `<small>sobre el ${Math.round(c.medido * 100)}% del gasto</small>` : ''}</td></tr>`).join('');
    }
    function pintar() {
        const base = filtradas(true), c = Object.fromEntries(Object.keys(GRUPOS).map(k => [k, base.filter(f => f.grupo === k).length]));
        c.pierden = base.filter(f => f.pierde).length;
        if (grupo && !c[grupo]) grupo = '';
        $('pa-grupos').innerHTML = [['', 'Todos', 'Con gasto, activos o para agregar', base.length], ...(c.pierden ? [['pierden', 'Pierden plata', 'Tienen algo para corregir', c.pierden]] : []), ...Object.keys(GRUPOS).filter(k => c[k]).map(k => [k, ...GRUPOS[k], c[k]])]
            .map(([k, t, s, x]) => `<button type="button" data-grupo="${k}" aria-pressed="${k === grupo}"><span>${esc(t)}</span><b>${n(x)}</b><small>${esc(s)}</small></button>`).join('');
        const l = ordenar(filtradas());
        $('pa-filas').innerHTML = l.slice(0, visibles).map(f => `<tr>
            <td class="sv-prod"><a href="${esc(link(f))}" target="_blank" rel="noopener">${esc(f.titulo || f.mla)}</a><small>${esc(f.sku || 'Sin SKU')} · ${esc(f.mla)}</small>${f.campana ? `<small>${esc(f.campana)}</small>` : ''}</td>
            <td class="sv-hacer">${esc(f.hacer)}</td>
            <td class="sv-num">${plata(f.precio)}${f.comp ? `<small>Otros desde ${plata(f.comp.desde)}</small><small>${n(f.comp.vendedores)} ${f.comp.vendedores === 1 ? 'precio' : 'precios'} · ${fecha(f.comp.fecha)}</small>` : ''}</td>
            <td class="sv-num">${plata(f.gasto)}<small>${n(f.clics)} clics</small></td>
            <td class="sv-num">${plata(f.venta)}${f.grupo === 'agregar' ? `<small>${n(f.solas)} u. en 90 días</small>` : `<small>${n(f.unidades)} u. con anuncio</small><small>${n(f.solas)} u. sin anuncio</small>`}</td>
            <td class="sv-num${mal(f.margen)}">${pct(f.margen)}</td>
            <td class="sv-num${mal(f.resultado)}">${plata(f.resultado)}</td></tr>`).join('') || '<tr><td colspan="7" class="sv-vacio">No hay anuncios con estos filtros.</td></tr>';
        $('pa-cantidad').textContent = l.length > visibles ? `Mostrando ${n(visibles)} de ${n(l.length)}` : `${n(l.length)} ${l.length === 1 ? 'anuncio' : 'anuncios'}`;
        $('pa-mas').hidden = l.length <= visibles;
        $('pa-excel').disabled = !l.length;
    }
    function avisar(texto, conectar) {
        $('pa-contenido').hidden = true; $('pa-aviso').hidden = false;
        $('pa-aviso').innerHTML = `<span>${esc(texto)}</span>${conectar ? '<button type="button">Conectar Mercado Libre</button><button type="button" data-otro-navegador>Entrar con un código</button>' : ''}`;
        if (conectar) $('pa-aviso').querySelector('button').addEventListener('click', () => { if (!window.open('/api/ml/login', 'ml-login', 'width=620,height=760')) location.href = '/api/ml/login'; });
    }
    async function cargar(uid) {
        avisar('Cargando publicidad…');
        let r, d;
        try {
            r = await fetch('/api/ml/sinventas?ver=publicidad' + (uid ? '&cuenta=' + encodeURIComponent(uid) : ''), { credentials: 'same-origin', cache: 'no-store' });
            d = await r.json();
        } catch (e) { cargada = false; return avisar('No se pudo cargar la publicidad. Revisá la conexión y volvé a entrar a esta sección.'); }
        if (r.status === 401) { cargada = false; return avisar('Conectá Mercado Libre para ver tu publicidad.', true); }
        if (!r.ok) { cargada = false; return avisar(d.error || 'No se pudo cargar la publicidad.'); }
        if (!d.activa) return avisar('La actualización diaria todavía no está activada.');
        if (d.sinDatos) { cargada = false; return avisar('Todavía no hay datos de publicidad de esta cuenta. Se leen en la próxima revisión diaria.'); }
        filas = desarmar(d); campanas = d.campanas;
        grupo = verTodos ? 'pierden' : Object.keys(GRUPOS).find(k => filas.some(f => f.grupo === k)) || ''; visibles = POR_PAGINA; verTodos = false;
        $('pa-campana').innerHTML = '<option value="">Todas</option>' + campanas.map(c => `<option>${esc(c.nombre)}</option>`).join('');
        $('pa-cuenta').innerHTML = d.cuentas.map(c => `<option value="${esc(c.uid)}"${c.uid === d.cuenta ? ' selected' : ''}>${esc(c.nick || c.uid)}</option>`).join('');
        $('pa-cuenta-campo').hidden = d.cuentas.length < 2;
        $('pa-aviso').hidden = true; $('pa-contenido').hidden = false;
        pintarCampanas(d); pintar();
    }
    function excel() {
        const r2 = (x) => x == null ? '' : Math.round(x * 100) / 100;
        const ws = XLSX.utils.json_to_sheet(ordenar(filtradas()).map(f => ({
            Recomendación: GRUPOS[f.grupo][0], 'Qué hacer': f.hacer, SKU: f.sku || '', Publicación: f.mla, Título: f.titulo, 'Campaña actual': f.campana || '', 'Campaña sugerida': f.destino || '',
            Precio: f.precio, 'Precio sugerido': f.sugerido ?? '', 'Competencia desde': f.comp ? f.comp.desde : '', 'Precios comparados': f.comp ? f.comp.vendedores : '', 'Fecha competencia': f.comp ? f.comp.fecha : '', Gasto: r2(f.gasto), Clics: f.clics, 'Ventas con anuncio': r2(f.venta), 'Unidades con anuncio': f.unidades, 'Unidades sin anuncio': f.solas,
            'Te queda %': r2(f.margen), Resultado: r2(f.resultado), Stock: f.stock ?? '', Link: link(f)
        })));
        ws['!cols'] = [20, 70, 20, 16, 55, 30, 30, 12, 14, 16, 11, 16, 12, 8, 16, 16, 16, 12, 12, 8, 55].map(wch => ({ wch }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Product Ads');
        XLSX.writeFile(wb, `Product_Ads_${new Date().toLocaleDateString('sv-SE')}.xlsx`);
    }

    // --- Aviso en Inicio: se lee de nuevo cada vez que se entra, sin borrar lo que ya se ve ---
    const EN_INICIO = 5;
    let pedido = 0;
    async function avisarEnInicio() {
        const caja = $('ini-anuncios'), este = ++pedido;
        let d;
        try {
            const r = await fetch('/api/ml/sinventas?ver=publicidad', { credentials: 'same-origin', cache: 'no-store' });
            d = r.ok ? await r.json() : null;
        } catch (e) { return; }
        if (este !== pedido) return;
        const { lista, pierden } = d && d.activa && !d.sinDatos ? anunciosQuePierden(desarmar(d)) : { lista: [] };
        avisarEnMenu('publicidad', lista.length);   // app.js
        caja.hidden = !lista.length;
        if (!lista.length) return;
        const cuenta = d.cuentas.length > 1 ? d.cuentas.find(c => c.uid === d.cuenta) : null, uno = lista.length === 1;
        caja.innerHTML = `<div class="cab"><h2>Product Ads</h2></div><p class="ads-total">${uno ? 'Un anuncio perdió' : `${n(lista.length)} anuncios perdieron`} <b class="t-mal">${plata(Math.abs(pierden))}</b>${cuenta ? ` en ${esc(cuenta.nick || cuenta.uid)}` : ''} del ${fecha(d.desde)} al ${fecha(d.hasta)}.</p>
            ${lista.slice(0, EN_INICIO).map(f => `<div class="ad"><div><a href="${esc(link(f))}" target="_blank" rel="noopener">${esc(f.titulo || f.mla)}</a><b class="t-mal">${plata(f.resultado)}</b></div><p>${esc(f.hacer)}</p></div>`).join('')}
            <button type="button" class="bot">${uno ? 'Ver el anuncio' : `Ver los ${n(lista.length)} anuncios`}</button>`;
        caja.querySelector('button').addEventListener('click', () => {
            verTodos = true; cargada = false;
            $('pa-buscar').value = ''; $('pa-orden').value = 'resultado';
            location.hash = 'publicidad';
        });
    }
    const enInicio = () => { if ($('tab-inicio').classList.contains('active')) avisarEnInicio(); };
    document.addEventListener('seccion', enInicio);
    if (!$('tab-inicio').classList.contains('active')) avisarEnInicio();   // para el número del menú

    const refiltrar = () => { visibles = POR_PAGINA; pintar(); };
    let demora;
    $('pa-buscar').addEventListener('input', () => { clearTimeout(demora); demora = setTimeout(refiltrar, 200); });
    ['pa-campana', 'pa-orden'].forEach(id => $(id).addEventListener('change', refiltrar));
    $('pa-cuenta').addEventListener('change', (e) => cargar(e.target.value));
    $('pa-grupos').addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        grupo = b.dataset.grupo; refiltrar();
        const nuevo = $('pa-grupos').querySelector('[aria-pressed="true"]'); if (nuevo) nuevo.focus();
    });
    $('pa-mas').addEventListener('click', () => { visibles += POR_PAGINA; pintar(); });
    $('pa-excel').addEventListener('click', excel);
    // Si en Competencia ML se actualizaron precios, al volver se leen de nuevo
    document.addEventListener('seccion', () => { if (cargada && filas.length && !$('tab-publicidad').classList.contains('active')) cargada = false; });
    const alEntrar = () => { if (!cargada && $('tab-publicidad').classList.contains('active')) { cargada = true; cargar(); } };
    document.addEventListener('seccion', alEntrar);
    window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.tipo === 'ml-login' && e.data.ok) { cargada = false; alEntrar(); enInicio(); } });
    alEntrar(); enInicio();
})();
