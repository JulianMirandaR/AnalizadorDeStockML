// Elements
const fileMl = document.getElementById('file-ml');
const fileSys = document.getElementById('file-sys');
const statusMl = document.getElementById('status-ml');
const statusSys = document.getElementById('status-sys');
const btnProcess = document.getElementById('btn-process');
const resultsPanel = document.getElementById('results-panel');
const resultsBody = document.getElementById('results-body');
const btnDownload = document.getElementById('btn-download');

// Drop zones
const dropZoneMl = document.getElementById('drop-zone-ml');
const dropZoneSys = document.getElementById('drop-zone-sys');

// Stats data
const stats = {
    mlMayor: document.getElementById('stat-ml-mayor'),
    missingMl: document.getElementById('stat-missing-ml'),
    warning: document.getElementById('stat-warning'),
    other: document.getElementById('stat-other')
};

let dataMl = null;
let dataSys = null;
let finalResults = [];

// NEW TABS LOGIC
const tabBtns = document.querySelectorAll('.tab-btn');
const tabContents = document.querySelectorAll('.tab-content');

function abrirMenu(abierto) {
    document.body.classList.toggle('nav-abierto', abierto);
    document.getElementById('nav-abrir').setAttribute('aria-expanded', String(abierto));
}

// La sección abierta queda en la dirección (#precios): se conserva al recargar y se puede guardar en favoritos.
function mostrarSeccion(tab) {
    const btn = [...tabBtns].find(b => b.dataset.tab === tab) || tabBtns[0];
    tabBtns.forEach(b => { b.classList.toggle('active', b === btn); b.removeAttribute('aria-current'); });
    btn.setAttribute('aria-current', 'page');
    tabContents.forEach(c => c.classList.toggle('active', c.id === `tab-${btn.dataset.tab}`));
    document.getElementById('nav-titulo').textContent = btn.querySelector('span').textContent;
    abrirMenu(false);
    window.scrollTo(0, 0);
    document.dispatchEvent(new CustomEvent('seccion'));
}

const irASeccion = (tab) => {
    if (location.hash.slice(1) === tab) mostrarSeccion(tab);
    else location.hash = tab;
};
tabBtns.forEach(btn => btn.addEventListener('click', () => irASeccion(btn.dataset.tab)));
document.querySelectorAll('[data-ir]').forEach(el => el.addEventListener('click', () => irASeccion(el.dataset.ir)));
window.addEventListener('hashchange', () => mostrarSeccion(location.hash.slice(1)));
document.getElementById('nav-abrir').addEventListener('click', () => abrirMenu(true));
document.getElementById('nav-fondo').addEventListener('click', () => abrirMenu(false));
document.addEventListener('keydown', e => { if (e.key === 'Escape') abrirMenu(false); });
mostrarSeccion(location.hash.slice(1));

// Aspecto claro u oscuro. Se guarda en este navegador; index.html lo aplica antes de mostrar la página.
function elegirTema(tema) {
    document.documentElement.dataset.tema = tema;
    document.querySelectorAll('[data-tema-a]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.temaA === tema)));
}
document.querySelectorAll('[data-tema-a]').forEach(b => b.addEventListener('click', () => {
    elegirTema(b.dataset.temaA);
    try { localStorage.setItem('tema', b.dataset.temaA); } catch (e) { /* sin permiso: dura hasta recargar */ }
}));
elegirTema(document.documentElement.dataset.tema === 'oscuro' ? 'oscuro' : 'claro');

// Usar la app en otro navegador: el que ya está conectado muestra un código y el otro lo escribe
async function pedirAcceso(datos) {
    const r = await fetch('/api/ml/status', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'No se pudo completar. Probá de nuevo.');
    return d;
}
async function otroNavegador() {
    let st;
    try { st = await (await fetch('/api/ml/status', { credentials: 'same-origin', cache: 'no-store' })).json(); } catch (e) { return Swal.fire('No se pudo conectar', 'Revisá la conexión y probá de nuevo.', 'error'); }
    const base = { customClass: { popup: 'co-reglas' }, showCancelButton: true, cancelButtonText: 'Cerrar' };
    if (st.conectado && st.conCodigo) {
        const s = await Swal.fire({ ...base, title: 'Este navegador entró con un código', html: '<p>Para habilitar otro más, hacelo desde el navegador que tiene la cuenta principal.</p>', confirmButtonText: 'Salir de la app acá' });
        if (s.isConfirmed) { await fetch('/api/ml/logout', { method: 'POST', credentials: 'same-origin' }); location.reload(); }
        return;
    }
    if (st.conectado) {
        const s = await Swal.fire({ ...base, title: 'Usar en otro navegador', confirmButtonText: 'Crear código',
            html: '<p>Te doy un código para entrar desde otro navegador, sin la cuenta principal de Mercado Libre. Quien entre ve todo y puede cambiar precios, igual que acá.</p>' });
        if (!s.isConfirmed) return;
        try {
            const d = await pedirAcceso({ accion: 'crear' }), l = d.navegadores;
            const q = await Swal.fire({ ...base, title: d.codigo, showConfirmButton: false, showDenyButton: l.length > 0, denyButtonText: 'Quitar acceso a los habilitados',
                html: `<p>En el otro navegador abrí <b>${escHoy(location.host)}</b>, tocá «Entrar con un código» y escribilo. Sirve una sola vez y vence en ${d.minutos} minutos.</p>${l.length ? `<p>Ya habilitados: ${l.map(x => `${escHoy(x.nombre)} (${new Date(x.creado).toLocaleDateString('es-AR', { day: 'numeric', month: 'numeric' })})`).join(', ')}.</p>` : ''}` });
            if (!q.isDenied) return;
            const n = (await pedirAcceso({ accion: 'quitar' })).quitados;
            await Swal.fire('Acceso quitado', `${n === 1 ? 'Se quitó 1 navegador' : `Se quitaron ${n} navegadores`}. El código que estaba en pantalla tampoco sirve.`, 'success');
        } catch (e) { Swal.fire('No se pudo completar', escHoy(e.message), 'error'); }
        return;
    }
    const s = await Swal.fire({ ...base, title: 'Entrar con un código', confirmButtonText: 'Entrar', cancelButtonText: 'Cancelar', focusConfirm: false,
        html: '<p>En el navegador que ya está conectado, tocá «Usar en otro navegador» (abajo en el menú) y creá el código.</p><label for="acc-codigo">Código</label><input id="acc-codigo" class="swal2-input" placeholder="ABCD-2345" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false">',
        didOpen: () => { const i = document.getElementById('acc-codigo'); i.focus(); i.addEventListener('keydown', e => { if (e.key === 'Enter') Swal.clickConfirm(); }); },
        showLoaderOnConfirm: true,
        preConfirm: async () => {
            const codigo = document.getElementById('acc-codigo').value;
            if (codigo.replace(/[^a-z0-9]/gi, '').length !== 8) return Swal.showValidationMessage('El código tiene 8 letras o números');
            try { return await pedirAcceso({ accion: 'canjear', codigo }); } catch (e) { Swal.showValidationMessage(e.message); }
        } });
    if (s.isConfirmed) location.reload();
}
document.addEventListener('click', (e) => { if (e.target.closest('[data-otro-navegador]')) otroNavegador(); });

// Cantidad para revisar al lado de una sección del menú
function avisarEnMenu(tab, cantidad) {
    const b = document.querySelector(`.tab-btn[data-tab="${tab}"]`); let s = b.querySelector('.nav-num');
    if (!cantidad) { if (s) s.remove(); return; }
    if (!s) { s = document.createElement('span'); s.className = 'nav-num'; b.append(s); }
    s.textContent = Number(cantidad).toLocaleString('es-AR'); s.title = 'Para revisar';
}

// --- INICIO: resultado de la actualización diaria ---
(function () {
    const caja = document.getElementById('ini-estado'), lugarRaros = document.getElementById('co-raros');
    const hoy = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
    document.getElementById('ini-fecha').textContent = hoy[0].toUpperCase() + hoy.slice(1);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const n = (x) => Number(x || 0).toLocaleString('es-AR');
    const cuando = (f) => new Date(f).toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

    function estadoCorrida(c) {
        const r = c.corrida;
        if (!c.conectada) return ['mal', 'Cuenta sin conectar'];
        if (!r) return ['', 'Todavía no se hizo la primera actualización'];
        if (r.estado === 'en_curso') return ['', 'Actualizando ahora…'];
        if (r.estado === 'error') return ['mal', `La actualización del ${cuando(r.inicio)} falló: ${(r.detalle && r.detalle.error) || 'sin detalle'}`];
        if (Date.now() - new Date(r.fin).getTime() > 36 * 3600000) return ['mal', `Sin actualizar desde el ${cuando(r.fin)}`];
        const avisos = ((r.detalle && r.detalle.avisos) || []).join('; ');
        return r.estado === 'parcial' ? ['regular', `Actualizada en parte el ${cuando(r.fin)}${avisos ? ': ' + avisos : ''}`] : ['', `Actualizada el ${cuando(r.fin)}`];
    }
    // Números de la cuenta: los de ventas van en Sin ventas y los de las publicaciones en Calidad
    function datos(d, calidad) {
        const pend = d.sinVentasVisitasPendientes ? `, ${n(d.sinVentasVisitasPendientes)} por medir` : '';
        return [
            ['Unidades vendidas en 7 días', d.unidades7, `${n(d.unidades7Previas)} en los 7 anteriores`],
            ['Publicaciones activas', d.activas, `${n(d.sinStock)} sin stock`],
            [`Sin ventas en ${d.diasSinVentas} días`, d.sinVentas, `${n(d.sinVentasConVisitas)} con visitas, ${n(d.sinVentasSinVisitas)} sin visitas${pend}`],
            ['Sin promoción', d.sinPromocion, 'con stock'],
            ['Productos sin cuotas', d.skusSinCuotas, 'SKU con stock'],
            [`Menos de ${d.pocasFotosMenosDe} fotos`, d.pocasFotos, 'publicaciones'],
            ['Cambios de precio', d.cambiosPrecio, 'desde ayer']
        ].filter((x, i) => (i >= 3 && i <= 5) === calidad).map(([t, v, s]) => `<div><dt>${esc(t)}</dt><dd>${n(v)}<small>${esc(s)}</small></dd></div>`).join('');
    }
    // --- Precios raros: los que la persona marcó como correctos no vuelven a aparecer mientras no cambie el precio ---
    const CLAVE_OK = 'precios_raros_ok';
    const leerOk = () => { try { return JSON.parse(localStorage.getItem(CLAVE_OK)) || {}; } catch (e) { return {}; } };
    const plata = (x) => '$ ' + Math.round(x).toLocaleString('es-AR');
    const estaOk = (p) => leerOk()[p.mla] === p.precio;
    function motivo(p) {
        if (p.porque === 'sku') return `El mismo SKU está a ${plata(p.ref)} en otra publicación`;
        if (p.porque === 'cambio') return `Antes estaba a ${plata(p.ref)}`;
        if (p.porque === 'nombre') return `Lo habitual en «${p.nombre}» es ${plata(p.ref)}`;
        return 'Muy por encima del resto de tus publicaciones';
    }
    const filaRara = (p) => `<li data-mla="${esc(p.mla)}"><div><a href="https://articulo.mercadolibre.com.ar/${esc(p.mla.replace(/^MLA/, 'MLA-'))}" target="_blank" rel="noopener">${esc(p.titulo)}</a><small>${esc(p.sku || 'Sin SKU')} · ${esc(p.mla)}</small></div>
        <div><b>${plata(p.precio)}</b><small>${esc(motivo(p))}</small>${p.pierde ? `<small class="ini-ojo">Perdés ${plata(p.pierde)} por venta</small>` : ''}${p.lista ? `<small class="ini-ojo">En tu lista ese SKU es: ${esc(p.lista)}</small>` : ''}</div><div class="ini-botones"><button type="button" class="principal" data-corregir="${esc(p.mla)}" aria-label="Corregir el precio de ${esc(p.titulo)}">Corregir precio</button><button type="button" data-ok="${esc(p.mla)}" aria-label="El precio de ${esc(p.titulo)} está bien">Está bien</button></div></li>`;
    function htmlRaros(todos) {
        todos = todos.filter(p => !p.corregido);
        const l = todos.filter(p => !estaOk(p)), ocultos = todos.length - l.length;
        const grupo = (t, x) => x.length ? `<h4>${t} <span>${n(x.length)}</span></h4><ul>${x.map(filaRara).join('')}</ul>` : '';
        const revisar = l.filter(p => !p.seguro), seguros = l.length - revisar.length;
        if (!todos.length) return '';
        return `<div class="ini-raros${seguros ? ' con-alerta' : ''}"><h3>${seguros ? `Revisá ${seguros === 1 ? 'este precio' : `estos ${n(seguros)} precios`}` : 'Precios: sin alertas importantes'}</h3>
            ${seguros ? '<p>Parecen mal cargados. Con «Corregir precio» elegís cuánto ganar y ves la cuenta antes de aplicarlo.</p>' : ''}
            ${grupo('Muy baratos: podés vender a pérdida', l.filter(p => p.seguro && p.tipo === 'barato'))}${grupo('Muy caros', l.filter(p => p.seguro && p.tipo === 'caro'))}
            ${revisar.length ? `<details><summary>${n(revisar.length)} más caros que lo habitual, pueden estar bien</summary><ul>${revisar.map(filaRara).join('')}</ul></details>` : ''}
            ${ocultos ? `<button type="button" class="ini-raros-volver" data-volver>Volver a mostrar ${n(ocultos)} que marcaste como correctos</button>` : ''}</div>`;
    }
    const raros = [];
    const contarRaros = () => avisarEnMenu('costos', raros.filter(p => p.seguro && !p.corregido && !estaOk(p)).length);
    function conectarRaros(div, todos) {
        const pintar = () => { contarRaros(); const abierto = !!div.querySelector('details[open]'); div.innerHTML = htmlRaros(todos); const d = div.querySelector('details'); if (d) d.open = abierto; };
        div.addEventListener('click', (e) => {
            const b = e.target.closest('button'); if (!b) return;
            if (b.dataset.corregir) { const p = todos.find(x => x.mla === b.dataset.corregir); abrirCorreccion(b.closest('li'), p, b); return; }   // corregir_precio.js
            if (!b.dataset.ok && !('volver' in b.dataset)) return;
            const ok = leerOk();
            if (b.dataset.ok) { const p = todos.find(x => x.mla === b.dataset.ok); ok[p.mla] = p.precio; } else todos.forEach(p => { delete ok[p.mla]; });
            try { localStorage.setItem(CLAVE_OK, JSON.stringify(ok)); } catch (err) { return; }
            pintar();
        });
        pintar();
    }

    async function cargar() {
        let r, d;
        try {
            r = await fetch('/api/ml/resumen', { credentials: 'same-origin', cache: 'no-store' });
            d = await r.json();
        } catch (e) { return CUENTA.recibir(null); } // sin servidor (página abierta en local): no se muestra nada
        CUENTA.recibir(r.ok ? d : null);   // cuenta.js
        if (!d.activa) return;
        caja.hidden = false;
        if (r.status === 401) {
            caja.innerHTML = '<div class="ini-aviso"><span>Conectá Mercado Libre para ver el resumen de cada mañana.</span><button type="button">Conectar Mercado Libre</button><button type="button" data-otro-navegador>Entrar con un código</button></div>';
            caja.querySelector('button').addEventListener('click', () => { if (!window.open('/api/ml/login', 'ml-login', 'width=620,height=760')) location.href = '/api/ml/login'; });
            return;
        }
        if (!r.ok) { caja.innerHTML = `<div class="ini-aviso">${esc(d.error || 'No se pudo cargar el resumen.')}</div>`; return; }
        const elegida = d.cuentas.find(c => c.uid === d.cuenta) || {}, [clase, texto] = estadoCorrida(elegida);
        caja.innerHTML = `<p class="${clase}">${CUENTA.varias() ? `${esc(CUENTA.nombre())}: ` : ''}${esc(texto)}</p>`;
        const conResumen = elegida.resumen ? [elegida] : [];
        const numeros = (calidad) => conResumen.map(c => datos(c.resumen.datos, calidad)).join('');
        document.getElementById('sv-cuenta-datos').innerHTML = numeros(false);
        document.getElementById('ca-cuenta-datos').innerHTML = numeros(true);
        raros.length = 0; lugarRaros.replaceChildren();
        conResumen.forEach(c => {
            const l = c.resumen.datos.preciosRaros || [], div = document.createElement('div');
            raros.push(...l); lugarRaros.append(div); conectarRaros(div, l);
        });
    }
    window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.tipo === 'ml-login' && e.data.ok) cargar(); });
    cargar();
})();

// --- COPIAR SKU AL PORTAPAPELES ---
// Copia el SKU y muestra un check breve en el botón como confirmación.
function copySku(sku, btn) {
    const text = String(sku == null ? '' : sku).trim();
    if (!text) return;
    const done = () => {
        if (!btn) return;
        const prev = btn.innerHTML;
        btn.classList.add('copied');
        btn.innerHTML = '<i class="fa-solid fa-check"></i>';
        setTimeout(() => { btn.classList.remove('copied'); btn.innerHTML = prev; }, 1200);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done).catch(() => fallbackCopySku(text, done));
    } else {
        fallbackCopySku(text, done);
    }
}
function fallbackCopySku(text, cb) {
    try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus(); ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        if (cb) cb();
    } catch (e) { console.error('No se pudo copiar el SKU', e); }
}

// Drag and drop handlers
function setupDropZone(dropZone, fileInput, statusElement, type) {
    dropZone.addEventListener('click', () => fileInput.click());
    
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
    });
    
    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('drag-over');
    });
    
    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
        
        if (e.dataTransfer.files.length) {
            fileInput.files = e.dataTransfer.files;
            handleFileSelect(fileInput, statusElement, type);
        }
    });

    fileInput.addEventListener('change', () => {
        if (fileInput.files.length === 0) return;
        handleFileSelect(fileInput, statusElement, type);
    });
}

// Auditoría Margaría retirada: sus elementos ya no existen en el HTML, se protege el acceso.
if (dropZoneMl && dropZoneSys) {
    setupDropZone(dropZoneMl, fileMl, statusMl, 'ml');
    setupDropZone(dropZoneSys, fileSys, statusSys, 'sys');
}

function handleFileSelect(input, statusElement, type) {
    if (input.files.length === 0) return;
    
    const file = input.files[0];
    statusElement.textContent = file.name;
    statusElement.classList.add('uploaded');
    
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            
            // Select sheet based on file type
            let targetSheetName = workbook.SheetNames[0];
            
            // ML exports use the 'Publicaciones' sheet
            if (type === 'ml') {
                if (workbook.SheetNames.includes('Publicaciones')) {
                    targetSheetName = 'Publicaciones';
                } else if (workbook.SheetNames.length > 2) {
                    targetSheetName = workbook.SheetNames[2]; // Usually the 3rd sheet if name was changed
                } else if (workbook.SheetNames.length > 1) {
                    targetSheetName = workbook.SheetNames[1];
                }
            }
            
            const worksheet = workbook.Sheets[targetSheetName];
            
            // Convert to array of arrays
            const json = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
            
            if (type === 'ml') {
                dataMl = parseMl(json);
            } else {
                dataSys = parseSys(json);
            }
            
            checkReady();
        } catch (error) {
            Swal.fire('Error', 'No se pudo leer el archivo Excel.', 'error');
            console.error(error);
        }
    };
    reader.readAsArrayBuffer(file);
}

function checkReady() {
    if (dataMl && dataSys) {
        btnProcess.disabled = false;
    }
}

// parsing logic
// Columna del depósito "Coronel Gil" (Caja Gil 681) en la planilla de ML. El export trae una
// columna de stock por depósito (Asicha, Caja Gil 681, Distri BS AS...), así que se busca por
// el nombre en los encabezados (primeras 5 filas) en vez de por posición.
// Ese depósito de ML tiene publicado el stock de TODAS las sucursales (Coronel Gil + Santiago
// Marzo + 1435), por eso se compara contra el total del sistema y no solo contra Coronel Gil.
// Devuelve el índice de la columna, -1 si la planilla no tiene stock por depósito (export viejo
// de un solo depósito), y lanza error si tiene depósitos pero ninguno es el de Coronel Gil.
function colStockGilMl(rows) {
    let porDeposito = false;
    for (let r = 0; r < Math.min(rows.length, 5); r++) {
        const row = rows[r] || [];
        for (let c = 0; c < row.length; c++) {
            const val = row[c] == null ? '' : String(row[c]);
            if (/^STORE_STOCK_QUANTITY/i.test(val)) porDeposito = true;
            else if (val.length < 40 && /\bgil\b/i.test(val)) return c;
        }
    }
    if (porDeposito) {
        const err = new Error('Sin columna de depósito Coronel Gil en la planilla de ML');
        err.userMessage = 'La planilla de ML tiene stock por depósito pero no encontré el de <b>Coronel Gil</b> (Caja Gil 681). Descargala de nuevo incluyendo ese depósito.';
        throw err;
    }
    return -1;
}

function parseMl(rows) {
    const map = {};
    const colGil = colStockGilMl(rows);
    const stockCol = colGil >= 0 ? colGil : 7; // export viejo: columna H
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row) continue;

        let sku = row[4];
        let stock = row[stockCol];
        let title = row[5];
        
        if (sku !== undefined && sku !== null && sku !== '') {
            sku = sku.toString().replace(/^['"]+/, '').replace(/['"]+$/, '').trim().toUpperCase();
            if (sku === "SKU") continue;
            
            const stockVal = parseInt(stock, 10);
            if (!isNaN(stockVal)) {
                map[sku] = {
                    stock: stockVal,
                    title: title ? title.toString().trim() : 'Sin título'
                };
            }
        }
    }
    return map;
}

function parseSys(rows) {
    const map = {};
    for (let i = 0; i < rows.length; i++) {
        const row = rows[i];
        if (!row) continue;
        
        let sku = row[3];
        let stock = row[9];
        
        if (sku !== undefined && sku !== null && sku !== '') {
            sku = sku.toString().replace(/^['"]+/, '').replace(/['"]+$/, '').trim().toUpperCase();
            
            stock = parseInt(stock, 10);
            if (!isNaN(stock)) {
                map[sku] = stock;
            }
        }
    }
    return map;
}

function parseSysNuevos(rows) {
    const map = {};
    for (let i = 1; i < rows.length; i++) {
        let row = rows[i];
        if (!row || row.length === 0) continue;
        
        if (row.length === 1 && typeof row[0] === 'string' && row[0].includes(';')) {
            row = row[0].split(';');
        } else if (typeof row[0] === 'string' && row[0].includes(';')) {
            let joinedRow = row.join(';');
            row = joinedRow.split(';');
        }
        
        if (row.length < 9) continue;
        
        let sku = row[1];
        let desc = row[2];
        let stockCoronel = parseInt(row[5], 10) || 0;      // Col F = Coronel Gil
        let stockSantiago = parseInt(row[6], 10) || 0;     // Col G = Santiago Marzo
        let stockSantiago1435 = parseInt(row[7], 10) || 0; // Col H = Santiago Marzo 1435
        let stockFull = parseInt(row[8], 10) || 0;         // Col I = ML Full
        // El stock de ML Full NO se cuenta en el total de sucursales: es el depósito
        // de Mercado Libre, no stock propio. Solo suman Coronel Gil, Santiago Marzo y 1435.
        let totalStock = stockCoronel + stockSantiago + stockSantiago1435;
        
        if (sku !== undefined && sku !== null && sku !== '') {
            sku = sku.toString().replace(/^['"]+/, '').replace(/['"]+$/, '').trim().toUpperCase();
            if (sku === "SKU") continue;
            
            const descVal = desc ? desc.toString().trim() : 'Neumático Sistema';
            
            if (map.hasOwnProperty(sku)) {
                map[sku].stock += totalStock;
                map[sku].gilStock += stockCoronel;
                map[sku].marzoStock += stockSantiago;
                map[sku].marzo1435Stock += stockSantiago1435;
                map[sku].fullStock += stockFull;
            } else {
                map[sku] = {
                    stock: totalStock,
                    descripcion: descVal,
                    gilStock: stockCoronel,
                    marzoStock: stockSantiago,
                    marzo1435Stock: stockSantiago1435,
                    fullStock: stockFull
                };
            }
        }
    }
    return map;
}

if (btnProcess) btnProcess.addEventListener('click', () => {
    btnProcess.disabled = true;
    btnProcess.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Procesando...';
    
    setTimeout(() => {
        analizarDatos();
        renderTable();
        
        resultsPanel.classList.remove('hidden');
        
        btnProcess.innerHTML = '<i class="fa-solid fa-bolt"></i> Analizar y Comparar Stock';
        btnProcess.disabled = false;
        
        Swal.fire({
            title: '¡Análisis Completado!',
            text: `Se encontraron ${finalResults.length} inconsistencias.`,
            icon: 'success',
        });
    }, 500); // Small delay for UX
});

function analizarDatos() {
    finalResults = [];
    
    let cMlMayor = 0;
    let cMissingMl = 0;
    let cWarning = 0;
    let cOther = 0;
    
    // Compare ML against System
    for (const rawSku in dataMl) {
        let originalMlStock = dataMl[rawSku].stock;
        let title = dataMl[rawSku].title;
        let skuForSystem = rawSku;
        let multiplier = 1;
        
        // Detectar si es un kit (ej: KITX2-32277 o 32277X2)
        const kitMatchPrefix = rawSku.match(/^KITX(\d+)-(.*)/);
        const kitMatchSuffix = rawSku.match(/^(.*)X(\d+)$/);
        
        if (kitMatchPrefix) {
            multiplier = parseInt(kitMatchPrefix[1], 10);
            skuForSystem = kitMatchPrefix[2]; // el SKU real en el sistema
        } else if (kitMatchSuffix) {
            multiplier = parseInt(kitMatchSuffix[2], 10);
            skuForSystem = kitMatchSuffix[1]; // el SKU real base
        }
        
        const mlStockEq = originalMlStock * multiplier;
        
        if (dataSys.hasOwnProperty(skuForSystem)) {
            const sysStock = dataSys[skuForSystem];
            
            if (mlStockEq !== sysStock) {
                const diff = mlStockEq - sysStock;
                let motivo = '';
                let badgeClass = '';
                
                if (mlStockEq > sysStock && mlStockEq < 10 && sysStock < 10) {
                    motivo = 'Stock ML mayor que Sistema (Riesgo)';
                    badgeClass = 'bg-danger';
                    cMlMayor++;
                } else if (Math.abs(diff) <= 2 && mlStockEq < 8 && sysStock < 8) {
                    motivo = 'Diferencia de 2 unidades o menos (Advertencia)';
                    badgeClass = 'bg-warning';
                    cWarning++;
                } else if (mlStockEq < 4 && sysStock > 6) {
                    motivo = 'Actualizar ML (Sistema tiene más stock)';
                    badgeClass = 'bg-info';
                    cOther++;
                } else {
                    // No cumple con ninguna de las reglas prioritarias de corrección
                    continue;
                }
                
                finalResults.push({
                    SKU: rawSku,
                    Title: title,
                    'Stock ML': originalMlStock,
                    'Multiplier': multiplier, // para mostrarlo en la tabla
                    'Stock Sistema': sysStock,
                    Diferencia: diff,
                    Motivo: motivo,
                    _badgeClass: badgeClass
                });
            }
        } else {
            // Note: User didn't request this case, but good to have if needed. Omitting for exact compliance.
        }
    }
    
    // Compare System against ML (for missing items)
    for (const sku in dataSys) {
        const sysStock = dataSys[sku];
        
        // Rule 3: System has SKU with stock, but it's not in ML
        if (!dataMl.hasOwnProperty(sku) && sysStock > 0) {
            cMissingMl++;
            finalResults.push({
                SKU: sku,
                Title: 'No en Mercado Libre',
                'Stock ML': 'No existe',
                'Stock Sistema': sysStock,
                Diferencia: -sysStock,
                Motivo: 'SKU no existe en ML (Publicar/Activar)',
                _badgeClass: 'bg-success'
            });
        }
    }
    
    // Update stats
    stats.mlMayor.textContent = cMlMayor;
    stats.missingMl.textContent = cMissingMl;
    stats.warning.textContent = cWarning;
    stats.other.textContent = cOther;
}

function renderTable() {
    resultsBody.innerHTML = '';
    
    // Sort by absolute difference from highest to lowest
    finalResults.sort((a, b) => {
        return Math.abs(b.Diferencia) - Math.abs(a.Diferencia);
    });
    
    finalResults.forEach(item => {
        const tr = document.createElement('tr');
        
        const mlDisplay = item.Multiplier > 1 
            ? `${item['Stock ML']} <span style="font-size: 0.8rem; color: var(--warning);">(x${item.Multiplier})</span>`
            : item['Stock ML'];
            
        tr.innerHTML = `
            <td><strong>${item.SKU}</strong></td>
            <td>${item.Title || 'Sin detalle'}</td>
            <td>${mlDisplay}</td>
            <td>${item['Stock Sistema']}</td>
            <td><span class="status-badge ${item._badgeClass}">${item.Motivo}</span></td>
        `;
        
        resultsBody.appendChild(tr);
    });
}

if (btnDownload) btnDownload.addEventListener('click', () => {
    // Preparar data para XLSX sin la propiedad _badgeClass
    const excelData = finalResults.map(item => {
        return {
            'SKU': item.SKU,
            'Título de Publicación': item.Title || 'Sin detalle',
            'Stock Mercado Libre': item['Stock ML'],
            'Stock Sistema': item['Stock Sistema'],
            'Motivo de Corrección': item.Motivo
        };
    });
    
    const ws = XLSX.utils.json_to_sheet(excelData);
    
    // Ajustar anchos
    const wscols = [
        {wch: 20}, // SKU
        {wch: 45}, // Título de Publicación
        {wch: 20}, // ML
        {wch: 20}, // Sys
        {wch: 50}  // Motivo
    ];
    ws['!cols'] = wscols;

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Correcciones Stock");
    
    // Save file
    const dateStr = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `Conciliacion_Stock_ML_${dateStr}.xlsx`);
});

// --- NUEVOS NEUMATICOS LOGIC ---
const fileMlNuevos = document.getElementById('file-ml-nuevos');
const fileSysNuevos = document.getElementById('file-sys-nuevos');
const estadoMlNuevos = document.getElementById('estado-ml-nuevos');
const statusSysNuevos = document.getElementById('status-sys-nuevos');
const btnProcessNuevos = document.getElementById('btn-process-nuevos');
const resultsPanelNuevos = document.getElementById('results-panel-nuevos');
const resultsBodyNuevos = document.getElementById('results-body-nuevos');
const btnDownloadNuevos = document.getElementById('btn-download-nuevos');

const dropZoneSysNuevos = document.getElementById('drop-zone-sys-nuevos');

const statsNuevos = {
    mlMayor: document.getElementById('stat-ml-mayor-nuevos'),
    missingMl: document.getElementById('stat-missing-ml-nuevos'),
    warning: document.getElementById('stat-warning-nuevos'),
    other: document.getElementById('stat-other-nuevos')
};

let listaNuevos = 'cubiertas';  // qué se revisa: cubiertas o lusqtoff
let mlNuevos = null;            // respuesta de la app: publicaciones de las dos listas
let stockNuevos = {};           // Excel guardados: { cubiertas: { nombre, archivo, subida, filas }, lusqtoff: … }
let dataMlNuevos = null;        // { SKU: { stock, title } }: publicaciones activas de la lista elegida
let otrosMlNuevos = new Set();  // SKU activos en ML en otra categoría
let dataSysNuevos = null;
let finalResultsNuevos = [];
let mlArrayBufferNuevos = null; // bytes originales de la planilla de ML (para re-subir)
let mlSheetNameNuevos = null;   // hoja de datos de esa planilla ("Publicaciones")

// Del Excel del sistema: suma los depósitos (sin ML Full) y separa cubiertas de Lüsqtoff. Lo demás no se guarda.
// Cada fila: [SKU, stock en los depósitos, descripción, stock en ML Full]
function interpretarStock(hoja) {
    const t = (x) => String(x == null ? '' : x).trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const i = hoja.slice(0, 10).findIndex(r => r.some(c => t(c) === 'SKU') && r.some(c => t(c) === 'CATEGORIA'));
    if (i < 0) return null;
    const cab = Array.from(hoja[i], t), sku = cab.indexOf('SKU'), cat = cab.indexOf('CATEGORIA'), prov = cab.indexOf('PROVEEDOR'), desc = cab.indexOf('DESCRIPCION'), full = cab.indexOf('ML FULL');
    const depositos = cab.flatMap((c, j) => /^STOCK /.test(c) && !/TOTAL|MINIMO|FULL/.test(c) ? [j] : []);
    if (!depositos.length) return null;
    const r = { cubiertas: [], lusqtoff: [] };
    hoja.slice(i + 1).forEach(f => {
        const k = String(f[sku] == null ? '' : f[sku]).trim(); if (!k) return;
        const tipo = prov >= 0 && /TIENDA TECHNO|LUSQTOFF/.test(t(f[prov])) ? 'lusqtoff' : /RADIAL|TRACTOR|NEUMATIC|CUBIERTA|CONVENCIONAL/.test(t(f[cat])) ? 'cubiertas' : null;
        if (tipo) r[tipo].push([k, depositos.reduce((s, j) => s + (Number(f[j]) || 0), 0), desc < 0 ? '' : String(f[desc] == null ? '' : f[desc]).trim(), full < 0 ? 0 : Number(f[full]) || 0]);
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
    if (!archivos.length || fileSysNuevos.disabled) return;
    fileSysNuevos.disabled = true;
    const lineas = [], decir = (x) => { statusSysNuevos.innerHTML = [...lineas, ...(x ? [x] : [])].map(t => `<span>${escHoy(t)}</span>`).join(''); };
    let primera = null;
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
                lineas.push(`${stockNuevos[k] ? stockNuevos[k].nombre : k}: ${d.guardada.toLocaleString('es-AR')} códigos guardados, ${d.conStock.toLocaleString('es-AR')} con stock.`);
                primera = primera || k;
            }
        } catch (e) { lineas.push(`${a.name}: ${e.message}`); }
    }
    if (primera) {
        document.dispatchEvent(new CustomEvent('stock-propio'));
        decir('Actualizando…');
        if (!archivos.length || !stockNuevos[listaNuevos] || !stockNuevos[listaNuevos].subida) listaNuevos = primera;
        resultsPanelNuevos.classList.add('hidden');
        await cargarMlNuevos();
    }
    decir(); fileSysNuevos.disabled = false; fileSysNuevos.value = '';
}
dropZoneSysNuevos.addEventListener('click', () => fileSysNuevos.click());
fileSysNuevos.addEventListener('click', (e) => e.stopPropagation());
fileSysNuevos.addEventListener('change', () => subirStock([...fileSysNuevos.files]));
['dragover', 'dragleave', 'drop'].forEach(t => dropZoneSysNuevos.addEventListener(t, (e) => {
    e.preventDefault(); dropZoneSysNuevos.classList.toggle('drag-over', t === 'dragover');
    if (t === 'drop') subirStock([...e.dataTransfer.files]);
}));

// Qué lista se revisa y de cuándo es su Excel
const listasNuevos = document.getElementById('listas-nuevos');
function elegirListaNuevos() {
    const de = (k) => mlNuevos.filas.filter(f => (f[4] || 'cubiertas') === k), s = stockNuevos[listaNuevos], otra = Object.keys(stockNuevos).filter(k => k !== listaNuevos);
    dataMlNuevos = mapaMlNuevos(de(listaNuevos));
    otrosMlNuevos = new Set([...mlNuevos.otros, ...otra.flatMap(k => de(k).map(f => f[0]))].map(normSkuMl));
    dataSysNuevos = s && s.subida ? Object.fromEntries(s.filas.map(([k, stock, descripcion, fullStock]) => [k, { stock, descripcion, fullStock }])) : null;
    const hoy = new Date().toDateString();
    listasNuevos.innerHTML = Object.values(stockNuevos).map(l => {
        const d = l.subida && new Date(l.subida), cuando = d && d.toLocaleString('es-AR', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
        return `<button type="button" data-lista="${l.id}" aria-pressed="${l.id === listaNuevos}"><span>${escHoy(l.nombre)}</span><b>${d ? l.conStock.toLocaleString('es-AR') : '—'}</b><small>${d ? `con stock, Excel del ${cuando}${d.toDateString() === hoy ? '' : ': no es de hoy'}` : 'Falta subir el Excel'}</small></button>`;
    }).join('');
    checkReadyNuevos();
}
listasNuevos.addEventListener('click', (e) => {
    const b = e.target.closest('[data-lista]'); if (!b || !mlNuevos || b.dataset.lista === listaNuevos) return;
    const abierto = !resultsPanelNuevos.classList.contains('hidden');
    listaNuevos = b.dataset.lista; elegirListaNuevos();
    listasNuevos.querySelector('[aria-pressed="true"]').focus();
    if (abierto && dataSysNuevos) { analizarDatosNuevos(); renderTableNuevos(); } else resultsPanelNuevos.classList.add('hidden');
});

function handleFileSelectNuevos(input, statusElement, type) {
    if (input.files.length === 0) return;
    const file = input.files[0];
    if (statusElement) { statusElement.textContent = file.name; statusElement.classList.add('uploaded'); }
    
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            
            let targetSheetName = workbook.SheetNames[0];
            if (type === 'ml') {
                // Solo para armar la planilla corregida: la comparación usa los datos de la app
                if (workbook.SheetNames.includes('Publicaciones')) {
                    targetSheetName = 'Publicaciones';
                } else if (workbook.SheetNames.length > 2) {
                    targetSheetName = workbook.SheetNames[2];
                } else if (workbook.SheetNames.length > 1) {
                    targetSheetName = workbook.SheetNames[1];
                }
            }
            
            const worksheet = workbook.Sheets[targetSheetName];
            const json = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
            
            if (type === 'ml') {
                // Se guarda el archivo original en crudo para poder devolver la planilla
                // de ML re-subible. Se re-lee limpio en cada descarga (sin arrastrar ediciones).
                mlArrayBufferNuevos = e.target.result;
                mlSheetNameNuevos = targetSheetName;
                descargarPlanillaMl();
            }

            checkReadyNuevos();
        } catch (error) {
            Swal.fire({ title: 'Error', html: error.userMessage || 'No se pudo leer el archivo Excel/CSV.', icon: 'error' });
            console.error(error);
        }
    };
    reader.readAsArrayBuffer(file);
}

// Stock de las cubiertas activas en Mercado Libre: se pide a la app, no hace falta el Excel
async function cargarMlNuevos() {
    estadoMlNuevos.textContent = 'Leyendo el stock de Mercado Libre…';
    try {
        const r = await fetch('/api/ml/sinventas?ver=stock', { credentials: 'same-origin', cache: 'no-store' });
        const d = await r.json();
        if (r.status === 401) throw new Error('Conectá Mercado Libre para comparar el stock.');
        if (!r.ok || !d.activa) throw new Error(d.error || 'La actualización diaria no está activada.');
        if (!d.filas.length) throw new Error('Todavía no hay publicaciones leídas. Se leen en la próxima revisión diaria.');
        mlNuevos = d; stockNuevos = Object.fromEntries(d.stockListas.map(l => [l.id, l]));
        elegirListaNuevos();
        const cuando = new Date(d.leido).toLocaleString('es-AR', { weekday: 'long', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
        estadoMlNuevos.textContent = `${d.filas.length.toLocaleString('es-AR')} publicaciones de cubiertas y Lüsqtoff de Mercado Libre. Leídas el ${cuando}`;
    } catch (e) {
        dataMlNuevos = null; mlNuevos = null;
        estadoMlNuevos.textContent = e instanceof TypeError || e instanceof SyntaxError ? 'No se pudo leer el stock de Mercado Libre. Volvé a entrar a esta sección.' : e.message;
    }
    checkReadyNuevos();
}
// Un SKU puede tener varias publicaciones: se toma el stock que más se repite y, si empatan, el mayor.
// El stock es el de los depósitos propios. conFull: todavía no se pudo separar lo que está en Full.
function mapaMlNuevos(filas) {
    const porSku = {}, masVisto = (l) => { const v = new Map(); l.forEach(x => v.set(x, (v.get(x) || 0) + 1)); return [...v].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0]; };
    filas.forEach(([sku, stock, titulo, propio]) => {
        const k = normSkuMl(sku);
        if (!k || stock == null) return;
        (porSku[k] || (porSku[k] = { title: titulo, l: [] })).l.push({ stock, propio });
    });
    return Object.fromEntries(Object.entries(porSku).map(([k, { title, l }]) => {
        const sabidas = l.filter(x => x.propio != null);
        if (!sabidas.length) return [k, { title, stock: masVisto(l.map(x => x.stock)), full: 0, conFull: true }];
        return [k, { title, stock: masVisto(sabidas.map(x => x.propio)), full: Math.max(0, ...sabidas.map(x => x.stock - x.propio)) }];
    }));
}
// Sin el detalle de ML, lo que está en Full se descuenta con la columna "ML Full" del Excel de stock.
// Si ya coincide con los depósitos propios no se toca: esa publicación no usa Full.
function sinFull(ml, sys, multiplier) {
    if (!ml.conFull || !sys || ml.stock * multiplier === sys.stock) return { stock: ml.stock, full: ml.full };
    const full = Math.min(ml.stock, Math.ceil(Math.max(0, sys.fullStock || 0) / multiplier)); // el Excel a veces trae Full en negativo
    return { stock: ml.stock - full, full };
}
const alEntrarNuevos = () => { if (document.getElementById('tab-nuevos').classList.contains('active')) cargarMlNuevos(); };
document.addEventListener('seccion', alEntrarNuevos);
window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.tipo === 'ml-login' && e.data.ok) alEntrarNuevos(); });
alEntrarNuevos();

function checkReadyNuevos() {
    btnProcessNuevos.disabled = !(dataMlNuevos && dataSysNuevos);
}

btnProcessNuevos.addEventListener('click', () => {
    btnProcessNuevos.disabled = true;
    btnProcessNuevos.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Procesando...';
    
    setTimeout(() => {
        analizarDatosNuevos();
        renderTableNuevos();
        
        resultsPanelNuevos.classList.remove('hidden');
        
        btnProcessNuevos.innerHTML = '<i class="fa-solid fa-bolt"></i> Analizar y Comparar Stock';
        btnProcessNuevos.disabled = false;
        
        Swal.fire({
            title: '¡Análisis Completado!',
            text: `Se encontraron ${finalResultsNuevos.length} inconsistencias.`,
            icon: 'success',
        });
    }, 500);
});

function analizarDatosNuevos() {
    finalResultsNuevos = [];
    
    let cMlMayor = 0;
    let cMissingMl = 0;
    let cWarning = 0;
    let cOther = 0;
    
    const combinedSys = dataSysNuevos || {};
    
    // Compare ML against System
    for (const rawSku in dataMlNuevos) {
        let title = dataMlNuevos[rawSku].title;
        let skuForSystem = rawSku;
        let multiplier = 1;
        
        const kitMatchPrefix = rawSku.match(/^KITX(\d+)-(.*)/);
        const kitMatchSuffix = rawSku.match(/^(.*)X(\d+)$/);
        
        if (kitMatchPrefix) {
            multiplier = parseInt(kitMatchPrefix[1], 10);
            skuForSystem = kitMatchPrefix[2];
        } else if (kitMatchSuffix) {
            multiplier = parseInt(kitMatchSuffix[2], 10);
            skuForSystem = kitMatchSuffix[1];
        }
        
        const { stock: originalMlStock, full: enFull } = sinFull(dataMlNuevos[rawSku], combinedSys[skuForSystem], multiplier);
        const mlStockEq = originalMlStock * multiplier;
        
        if (combinedSys.hasOwnProperty(skuForSystem)) {
            const sysItem = combinedSys[skuForSystem];
            const sysStock = sysItem.stock;
            const sysDesc = sysItem.descripcion;

            if (mlStockEq !== sysStock) {
                const diff = mlStockEq - sysStock;
                let motivo = '';
                let badgeClass = '';
                
                if (mlStockEq > sysStock && mlStockEq < 10 && sysStock < 10) {
                    motivo = 'Stock ML mayor que Sistema (Riesgo)';
                    badgeClass = 'bg-danger';
                    cMlMayor++;
                } else if (Math.abs(diff) <= 2 && mlStockEq < 8 && sysStock < 8) {
                    motivo = 'Diferencia de 2 unidades o menos (Advertencia)';
                    badgeClass = 'bg-warning';
                    cWarning++;
                } else if (mlStockEq < 4 && sysStock > 6) {
                    motivo = 'Actualizar ML (Sistema tiene más stock)';
                    badgeClass = 'bg-info';
                    cOther++;
                } else {
                    continue;
                }
                
                finalResultsNuevos.push({
                    SKU: rawSku,
                    Title: title || sysDesc || 'Sin detalle',
                    'Stock ML': originalMlStock,
                    'En Full': enFull,
                    'Multiplier': multiplier,
                    'Stock Sistema': sysStock,
                    Diferencia: diff,
                    Motivo: motivo,
                    _badgeClass: badgeClass
                });
            }
        }
    }
    
    // Compare System against ML (for missing items)
    for (const sku in combinedSys) {
        const sysItem = combinedSys[sku];
        const sysStock = sysItem.stock;
        const sysDesc = sysItem.descripcion;

        if (!dataMlNuevos.hasOwnProperty(sku) && !otrosMlNuevos.has(sku) && sysStock > 0) {
            cMissingMl++;
            finalResultsNuevos.push({
                SKU: sku,
                Title: sysDesc || 'Sin detalle',
                'Stock ML': 'No existe',
                'Stock Sistema': sysStock,
                Diferencia: -sysStock,
                Motivo: 'SKU no existe en ML (Publicar/Activar)',
                _badgeClass: 'bg-success'
            });
        }
    }
    
    statsNuevos.mlMayor.textContent = cMlMayor;
    statsNuevos.missingMl.textContent = cMissingMl;
    statsNuevos.warning.textContent = cWarning;
    statsNuevos.other.textContent = cOther;
}

// Tocar una cantidad deja solo esas filas; tocarla de nuevo muestra todas. Lo escrito en cada fila se conserva.
const filtrosNuevos = [...document.querySelectorAll('#results-panel-nuevos [data-filtro]')];
function filtrarNuevos(clase) {
    filtrosNuevos.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filtro === clase)));
    [...resultsBodyNuevos.rows].forEach(tr => { tr.hidden = !!clase && !tr.querySelector('.status-badge.' + clase); });
}
filtrosNuevos.forEach(b => b.addEventListener('click', () => filtrarNuevos(b.getAttribute('aria-pressed') === 'true' ? '' : b.dataset.filtro)));

function renderTableNuevos() {
    filtrarNuevos('');
    resultsBodyNuevos.innerHTML = '';
    
    finalResultsNuevos.sort((a, b) => {
        return Math.abs(b.Diferencia) - Math.abs(a.Diferencia);
    });
    
    finalResultsNuevos.forEach(item => {
        const tr = document.createElement('tr');
        
        const mlDisplay = item.Multiplier > 1 
            ? `${item['Stock ML']} <span style="font-size: 0.8rem; color: var(--warning);">(x${item.Multiplier})</span>`
            : item['Stock ML'];
            
        const enML = item['Stock ML'] !== 'No existe';
        const stockInput = enML
            ? `<div class="ml-stock-field" title="Stock que se subirá a Mercado Libre para este SKU. Dejalo vacío si no querés cambiarlo.">
                    <i class="fa-solid fa-arrow-right-to-bracket"></i>
                    <input type="number" class="ml-stock-input" data-sku="${item.SKU}" placeholder="${item['Stock Sistema']}" min="0" step="1" inputmode="numeric">
               </div>`
            : `<div class="ml-stock-field ml-stock-na" title="No existe como publicación en ML: no se puede actualizar por planilla.">—</div>`;

        tr.innerHTML = `
            <td>
                <span class="sku-cell">
                    <strong>${item.SKU}</strong>
                    <button type="button" class="copy-sku-btn" data-sku="${item.SKU}" title="Copiar SKU" aria-label="Copiar SKU"><i class="fa-regular fa-copy"></i></button>
                </span>
                ${stockInput}
            </td>
            <td>${item.Title || 'Sin detalle'}</td>
            <td>${mlDisplay}${item['En Full'] ? `<small>y ${item['En Full']} en Full</small>` : ''}</td>
            <td>${item['Stock Sistema']}</td>
            <td><span class="status-badge ${item._badgeClass}">${item.Motivo}</span></td>
        `;

        resultsBodyNuevos.appendChild(tr);
    });
}

// Botón "copiar SKU" en la tabla de auditoría (delegación de eventos).
resultsBodyNuevos.addEventListener('click', (e) => {
    const btn = e.target.closest('.copy-sku-btn');
    if (btn) copySku(btn.dataset.sku, btn);
});

btnDownloadNuevos.addEventListener('click', () => {
    const excelData = finalResultsNuevos.map(item => {
        return {
            'SKU': item.SKU,
            'Título de Publicación': item.Title || 'Sin detalle',
            'Stock Mercado Libre (sin Full)': item['Stock ML'],
            'Stock Sistema': item['Stock Sistema'],
            'Motivo de Corrección': item.Motivo
        };
    });
    
    const ws = XLSX.utils.json_to_sheet(excelData);
    
    const wscols = [
        {wch: 20}, // SKU
        {wch: 45}, // Título
        {wch: 20}, // ML
        {wch: 20}, // Sys
        {wch: 50}  // Motivo
    ];
    ws['!cols'] = wscols;

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Correcciones Nuevos");
    
    const dateStr = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `Conciliacion_Nuevos_${CUENTA.archivo()}${dateStr}.xlsx`);
});

// --- DESCARGAR PLANILLA DE ML CON EL STOCK ACTUALIZADO ---
// Edita los BYTES internos del .xlsx original (es un zip) y cambia únicamente las celdas de stock
// (columna STOCK_FLEX / "En mi depósito") de los SKU que el usuario completó. NO se regenera el
// archivo con la librería: así ML recibe su plantilla idéntica (hojas ocultas, imágenes, estilos,
// validaciones) con solo los números tocados, y la acepta al re-subir. Las publicaciones que no
// tocaste quedan con su stock original, así ML no las modifica.
function normSkuMl(s) {
    return String(s == null ? '' : s).replace(/^['"]+/, '').replace(/['"]+$/, '').trim().toUpperCase();
}

// Ubica el XML de una hoja por su nombre, dentro del zip ya descomprimido (map name -> path).
function rutaHojaXml(zipObj, sheetName) {
    const dec = new TextDecoder();
    const wbXml = zipObj['xl/workbook.xml'] ? dec.decode(zipObj['xl/workbook.xml']) : '';
    const relsXml = zipObj['xl/_rels/workbook.xml.rels'] ? dec.decode(zipObj['xl/_rels/workbook.xml.rels']) : '';
    if (!wbXml || !relsXml) return null;
    const unesc = s => String(s).replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
    let rid = null;
    const tags = wbXml.match(/<sheet\b[^>]*>/g) || [];
    for (const t of tags) {
        const nm = (t.match(/name="([^"]*)"/) || [])[1];
        const id = (t.match(/r:id="([^"]*)"/) || [])[1];
        if (nm != null && unesc(nm) === sheetName) { rid = id; break; }
    }
    if (!rid) return null;
    const rel = relsXml.match(new RegExp('<Relationship\\b[^>]*Id="' + rid + '"[^>]*>'));
    if (!rel) return null;
    let target = (rel[0].match(/Target="([^"]*)"/) || [])[1];
    if (!target) return null;
    target = target.replace(/^\//, '');
    if (!target.startsWith('xl/')) target = 'xl/' + target;
    return target;
}

fileMlNuevos.addEventListener('change', () => { handleFileSelectNuevos(fileMlNuevos, null, 'ml'); fileMlNuevos.value = ''; });
document.getElementById('btn-download-ml-planilla').addEventListener('click', async () => {
    if (![...document.querySelectorAll('#results-body-nuevos .ml-stock-input')].some(i => i.value.trim() !== '')) {
        Swal.fire('Sin cambios', 'Completá el stock de al menos un SKU antes de armar la planilla.', 'info');
        return;
    }
    const { isConfirmed } = await Swal.fire({
        title: 'Elegí el Excel de Mercado Libre', icon: 'info', showCancelButton: true, confirmButtonText: 'Elegir archivo', cancelButtonText: 'Cancelar',
        html: 'Mercado Libre solo acepta su propia planilla. Descargala de <b>Modificar publicaciones</b> con <b>SKU</b> y <b>Stock en tu depósito</b>, y acá se completa con el stock que cargaste.'
    });
    if (isConfirmed) fileMlNuevos.click();
});
function descargarPlanillaMl() {
    if (typeof fflate === 'undefined') {
        Swal.fire('Error', 'No se pudo cargar la librería para editar el Excel (fflate). Revisá tu conexión y recargá.', 'error');
        return;
    }

    // Junta los valores que el usuario cargó en los casilleros.
    const updates = new Map(); // SKU normalizado -> stock (número)
    document.querySelectorAll('#results-body-nuevos .ml-stock-input').forEach(inp => {
        const v = String(inp.value).trim();
        if (v === '') return;
        const n = parseInt(v, 10);
        if (isNaN(n) || n < 0) return;
        updates.set(normSkuMl(inp.dataset.sku), n);
    });

    if (updates.size === 0) {
        Swal.fire('Sin cambios', 'Completá el stock de al menos un SKU (los que están en rojo o azul) antes de descargar.', 'info');
        return;
    }

    // 1) Con la librería solo LOCALIZAMOS qué celdas de stock hay que cambiar (no reescribimos nada).
    const wb = XLSX.read(mlArrayBufferNuevos, { type: 'array' });
    const sheetName = (mlSheetNameNuevos && wb.Sheets[mlSheetNameNuevos])
        ? mlSheetNameNuevos
        : (wb.SheetNames.includes('Publicaciones') ? 'Publicaciones' : wb.SheetNames[wb.SheetNames.length - 1]);
    const ws = wb.Sheets[sheetName];
    if (!ws || !ws['!ref']) {
        Swal.fire('Error', 'No se pudo leer la hoja de publicaciones de la planilla de ML.', 'error');
        return;
    }

    const range = XLSX.utils.decode_range(ws['!ref']);
    let skuCol = 4, stockCol = 7; // defaults E y H
    for (let r = range.s.r; r <= Math.min(range.s.r + 6, range.e.r); r++) {
        for (let c = range.s.c; c <= range.e.c; c++) {
            const cell = ws[XLSX.utils.encode_cell({ r, c })];
            const val = cell && cell.v != null ? String(cell.v).trim().toUpperCase() : '';
            if (val === 'SKU') skuCol = c;
            if (val === 'STOCK_FLEX' || val === 'EN MI DEPOSITO' || val === 'EN MI DEPÓSITO') stockCol = c;
        }
    }
    // Planilla con stock por depósito: se escribe en el de Coronel Gil (nunca en Asicha u otro).
    try {
        const colGil = colStockGilMl(XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }));
        if (colGil >= 0) stockCol = colGil;
    } catch (err) {
        Swal.fire({ title: 'Error', html: err.userMessage || err.message, icon: 'error' });
        return;
    }

    const cellEdits = {}; // "H270" -> 5
    let changed = 0;
    const found = new Set();
    for (let r = range.s.r; r <= range.e.r; r++) {
        const skuCell = ws[XLSX.utils.encode_cell({ r, c: skuCol })];
        if (!skuCell || skuCell.v == null) continue;
        const key = normSkuMl(skuCell.v);
        if (!updates.has(key)) continue;
        cellEdits[XLSX.utils.encode_cell({ r, c: stockCol })] = updates.get(key);
        changed++;
        found.add(key);
    }

    const notFound = [];
    updates.forEach((_, k) => { if (!found.has(k)) notFound.push(k); });

    if (changed === 0) {
        Swal.fire('Sin coincidencias', 'Ninguno de los SKU que completaste aparece en la planilla de ML.' + (notFound.length ? '<br><br>' + notFound.join(', ') : ''), 'warning');
        return;
    }

    // 2) Editamos los bytes: descomprimimos el zip, tocamos solo el XML de la hoja, y re-comprimimos.
    let outBytes;
    try {
        const zipObj = fflate.unzipSync(new Uint8Array(mlArrayBufferNuevos));
        const path = rutaHojaXml(zipObj, sheetName) || 'xl/worksheets/sheet' + (wb.SheetNames.indexOf(sheetName) + 1) + '.xml';
        if (!zipObj[path]) throw new Error('No se encontró el XML de la hoja ' + sheetName);

        const dec = new TextDecoder();
        const enc = new TextEncoder();
        let xml = dec.decode(zipObj[path]);

        const cellXml = (addr, attrs, v) => {
            const a = String(attrs || '').replace(/\s*t="[^"]*"/, ''); // se fuerza tipo numérico
            return '<c r="' + addr + '"' + a + ' t="n"><v>' + v + '</v></c>';
        };

        Object.keys(cellEdits).forEach(addr => {
            const v = cellEdits[addr];
            const selfRe = new RegExp('<c r="' + addr + '"([^>]*?)/>');
            if (selfRe.test(xml)) {
                xml = xml.replace(selfRe, (m, a) => cellXml(addr, a, v));
            } else {
                const fullRe = new RegExp('<c r="' + addr + '"([^>]*?)>[\\s\\S]*?</c>');
                xml = xml.replace(fullRe, (m, a) => cellXml(addr, a, v));
            }
        });

        zipObj[path] = enc.encode(xml);
        outBytes = fflate.zipSync(zipObj);
    } catch (err) {
        console.error('Error editando la planilla de ML', err);
        Swal.fire('Error', 'No se pudo generar la planilla: ' + err.message, 'error');
        return;
    }

    const blob = new Blob([outBytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const dateStr = new Date().toISOString().split('T')[0];
    a.download = `Planilla_ML_stock_${dateStr}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    Swal.fire({
        title: '¡Planilla lista!',
        html: `Se actualizó el stock de <strong>${changed}</strong> publicación/es en la planilla de ML (los SKU que editaste).` +
              `<br>El resto queda con su stock actual, así ML no lo modifica.` +
              (notFound.length ? `<br><br><span style="color:var(--ojo);">No se encontraron en la planilla:</span> ${notFound.join(', ')}` : '') +
              `<br><br>Subila a Mercado Libre tal cual (Modificar publicaciones → subir Excel).`,
        icon: 'success',
    });
}

// --- DYNAMIC PARSER FOR MERCADO LIBRE FULL STOCK ---
function parseMlFullStock(rows) {
    const map = {};
    
    let headerRowIdx = -1;
    for (let i = 0; i < Math.min(rows.length, 15); i++) {
        const row = rows[i];
        if (row && row.some(cell => typeof cell === 'string' && cell.trim().toUpperCase() === 'SKU')) {
            headerRowIdx = i;
            break;
        }
    }
    
    if (headerRowIdx === -1) {
        throw new Error("No se encontró la fila con el campo 'SKU' en el archivo de Full.");
    }

    const firstHeaderRow = rows[headerRowIdx].map(h => String(h).trim().toUpperCase());
    const idxSku = firstHeaderRow.indexOf('SKU');

    // El nuevo formato de Mercado Libre (hoja "Resumen") reparte el encabezado
    // real en varias filas: la fila principal + subtítulos por grupo de columnas
    // (ej. "Unidades en Full" / "Aptas para vender"). Mientras la columna de SKU
    // venga vacía seguimos acumulando esas filas al encabezado combinado.
    const headerRows = [rows[headerRowIdx]];
    let dataStartIdx = headerRowIdx + 1;
    while (dataStartIdx < rows.length && headerRows.length < 5) {
        const row = rows[dataStartIdx];
        const skuCell = row ? row[idxSku] : undefined;
        const isBlankSku = skuCell === undefined || skuCell === null || String(skuCell).trim() === '';
        if (!isBlankSku) break;
        headerRows.push(row);
        dataStartIdx++;
    }

    const numCols = Math.max(...headerRows.map(r => r.length));
    const headers = [];
    for (let c = 0; c < numCols; c++) {
        headers.push(headerRows.map(r => (r[c] !== undefined && r[c] !== null) ? String(r[c]).trim() : '').join(' ').trim().toUpperCase());
    }

    // Busca por etapas: primero frases específicas (evita falsos positivos como
    // "Publicaciones con este PRODUCTO" o "...más vendidos EN FULL...") y sólo
    // si no aparecen recurre a coincidencias más genéricas.
    const findHeaderIdx = (stages) => {
        for (const stage of stages) {
            const idx = headers.findIndex(h => stage.exact ? h === stage.value : h.includes(stage.value));
            if (idx !== -1) return idx;
        }
        return -1;
    };

    const idxTitle = findHeaderIdx([
        { value: 'PRODUCTO', exact: true },
        { value: 'TÍTULO' },
        { value: 'TITLE' },
        { value: 'PRODUCTO' }
    ]);
    const idxPending = findHeaderIdx([
        { value: 'PENDIENTES DE INGRESO' },
        { value: 'PENDIENTES' },
        { value: 'CAMINO' }
    ]);
    const idxFull = findHeaderIdx([
        { value: 'APTAS PARA VENDER' },
        { value: 'APTAS' },
        { value: 'EN FULL' }
    ]);
    const idxSales = findHeaderIdx([
        { value: 'VENDIDAS' },
        { value: 'VENTAS ÚLTIMOS 30 DÍAS (U.)' },
        { value: 'VENTAS ÚLTIMOS 30 DÍAS' },
        { value: 'VENTAS (U.)' }
    ]);

    if (idxSku === -1 || idxFull === -1) {
        throw new Error("El archivo de Full no tiene las columnas requeridas (SKU y Unidades en Full).");
    }

    for (let i = dataStartIdx; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length === 0) continue;
        
        let skuVal = row[idxSku];
        if (skuVal === undefined || skuVal === null || skuVal === '') continue;
        
        let sku = skuVal.toString().trim().toUpperCase();
        if (sku === "SKU" || sku.includes("PENDIENTES DE INGRESO") || sku.includes("ESTADO DE TU STOCK")) continue;
        
        const title = idxTitle !== -1 && row[idxTitle] ? String(row[idxTitle]).trim() : 'Neumático Full';
        const pendingVal = idxPending !== -1 ? parseInt(row[idxPending], 10) || 0 : 0;
        const fullVal = idxFull !== -1 ? parseInt(row[idxFull], 10) || 0 : 0;
        const salesVal = idxSales !== -1 ? parseInt(row[idxSales], 10) || 0 : 0;
        
        if (map.hasOwnProperty(sku)) {
            map[sku].aptas += fullVal;
            map[sku].pendientes += pendingVal;
            map[sku].ventas30 += salesVal;
        } else {
            map[sku] = {
                sku: sku,
                title: title,
                aptas: fullVal,
                pendientes: pendingVal,
                ventas30: salesVal
            };
        }
    }
    return map;
}

// --- LOGICA DE SUGERENCIA DE ENVIOS A MERCADO LIBRE FULL ---
const fileMlFullStock = document.getElementById('file-ml-full-stock');
const fileSysRestock = document.getElementById('file-sys-restock');
const statusMlFullStock = document.getElementById('status-ml-full-stock');
const statusSysRestock = document.getElementById('status-sys-restock');
const btnProcessRestock = document.getElementById('btn-process-restock');
const resultsPanelRestock = document.getElementById('results-panel-restock');
const resultsBodyRestock = document.getElementById('results-body-restock');
const btnDownloadRestock = document.getElementById('btn-download-restock');

const dropZoneMlFullStock = document.getElementById('drop-zone-ml-full-stock');
const dropZoneSysRestock = document.getElementById('drop-zone-sys-restock');

const inputRestockTarget = document.getElementById('restock-target');
const checkboxRestockUseSales = document.getElementById('restock-use-sales');

const statsRestock = {
    models: document.getElementById('stat-restock-models'),
    total: document.getElementById('stat-restock-total'),
    gil: document.getElementById('stat-restock-gil'),
    marzo: document.getElementById('stat-restock-marzo'),
    marzo1435: document.getElementById('stat-restock-marzo1435')
};

let dataMlFullStock = null;
let dataSysRestock = null;
let finalResultsRestock = [];

// Ventas AR de Mercado Libre (opcional): si se carga, reemplaza la columna de ventas del Excel de Full.
const fileMlFullVentas = document.getElementById('file-ml-full-ventas');
const statusMlFullVentas = document.getElementById('status-ml-full-ventas');
const dropZoneMlFullVentas = document.getElementById('drop-zone-ml-full-ventas');
const inputRestockSalesDays = document.getElementById('restock-sales-days');
const thRestockVentas = document.getElementById('th-restock-ventas');
let dataVentasFull = null;          // { rows: [{sku, units, ts}], maxTs, minTs, descartadas, fileName }
let ventasFullLabel = 'Ventas (30 días)';

const MESES_ES_FULL = { enero: 0, febrero: 1, marzo: 2, abril: 3, mayo: 4, junio: 5, julio: 6,
    agosto: 7, septiembre: 8, setiembre: 8, octubre: 9, noviembre: 10, diciembre: 11 };

// "3 de noviembre de 2026 11:01 hs." -> timestamp. Acepta también fechas de Excel (serial/Date).
function parseFechaVentaML(v) {
    if (v instanceof Date) return v.getTime();
    if (typeof v === 'number' && v > 20000) return Math.round((v - 25569) * 86400000);
    const m = String(v || '').toLowerCase().match(/(\d{1,2})\s+de\s+([a-záéíóú]+)\s+de\s+(\d{4})(?:\s+(\d{1,2}):(\d{2}))?/);
    if (!m || !(m[2] in MESES_ES_FULL)) return null;
    return new Date(+m[3], MESES_ES_FULL[m[2]], +m[1], +(m[4] || 0), +(m[5] || 0)).getTime();
}

// Lee el export "Ventas AR". Las columnas se detectan por nombre (ML cambia el layout entre descargas).
// Se descartan ventas canceladas/devueltas para no inflar la demanda con ventas que no se concretaron.
function parseVentasFullAR(rows) {
    let h = -1;
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
        const cols = (rows[i] || []).map(c => String(c === undefined || c === null ? '' : c).trim().toLowerCase());
        if (cols.includes('sku') && cols.includes('unidades')) { h = i; break; }
    }
    if (h === -1) {
        throw new Error("El Excel no tiene las columnas 'SKU' y 'Unidades'. Subí el reporte 'Ventas AR' de Mercado Libre.");
    }
    const cols = rows[h].map(c => String(c === undefined || c === null ? '' : c).trim().toLowerCase());
    const iSku = cols.indexOf('sku');
    const iUni = cols.indexOf('unidades');
    const iEstado = cols.indexOf('estado');
    const iFecha = cols.findIndex(c => c.startsWith('fecha de venta'));

    const out = { rows: [], maxTs: null, minTs: null, descartadas: 0 };
    for (let i = h + 1; i < rows.length; i++) {
        const row = rows[i];
        if (!row || row.length === 0) continue;
        const sku = String(row[iSku] === undefined || row[iSku] === null ? '' : row[iSku]).trim().toUpperCase();
        if (!sku) continue;
        const estado = iEstado !== -1 ? String(row[iEstado] || '') : '';
        if (/cancela|devoluci/i.test(estado)) { out.descartadas++; continue; }
        const units = parseFloat(row[iUni]) || 0;
        if (units <= 0) continue;
        const ts = iFecha !== -1 ? parseFechaVentaML(row[iFecha]) : null;
        if (ts !== null) {
            if (out.maxTs === null || ts > out.maxTs) out.maxTs = ts;
            if (out.minTs === null || ts < out.minTs) out.minTs = ts;
        }
        out.rows.push({ sku, units, ts });
    }
    return out;
}

function diasVentasFull() {
    return Math.max(1, parseInt(inputRestockSalesDays.value, 10) || 30);
}

// Unidades por SKU dentro de los últimos N días (contados desde la venta más reciente del archivo).
function ventasPorSkuFull(dias) {
    if (!dataVentasFull) return null;
    const cutoff = dataVentasFull.maxTs !== null ? dataVentasFull.maxTs - dias * 86400000 : null;
    const map = {};
    dataVentasFull.rows.forEach(r => {
        if (cutoff !== null && r.ts !== null && r.ts < cutoff) return;
        map[r.sku] = (map[r.sku] || 0) + r.units;
    });
    return map;
}

function refrescarEstadoVentasFull() {
    if (!dataVentasFull) return;
    const dias = diasVentasFull();
    const map = ventasPorSkuFull(dias);
    const skus = Object.keys(map).length;
    const uds = Object.values(map).reduce((a, b) => a + b, 0);
    const fmtF = (ts) => new Date(ts).toLocaleDateString('es-AR');
    let rango = '';
    if (dataVentasFull.maxTs !== null) {
        const desde = Math.max(dataVentasFull.minTs, dataVentasFull.maxTs - dias * 86400000);
        rango = ` · ${fmtF(desde)} al ${fmtF(dataVentasFull.maxTs)}`;
    }
    statusMlFullVentas.textContent = `✓ ${dataVentasFull.fileName} — ${skus} SKUs, ${Math.round(uds)} uds. en ${dias} días${rango}`
        + (dataVentasFull.descartadas ? ` (${dataVentasFull.descartadas} canceladas/devueltas descartadas)` : '');
    statusMlFullVentas.classList.add('uploaded');
}

function handleVentasFullFile(input) {
    const file = input.files[0];
    if (!file) return;
    statusMlFullVentas.textContent = 'Procesando...';
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
            const ws = wb.Sheets[wb.SheetNames[0]];
            const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
            dataVentasFull = parseVentasFullAR(rows);
            dataVentasFull.fileName = file.name;
            refrescarEstadoVentasFull();
        } catch (error) {
            dataVentasFull = null;
            statusMlFullVentas.textContent = 'Error al leer';
            statusMlFullVentas.classList.remove('uploaded');
            Swal.fire('Error', 'No se pudo leer el Excel de ventas: ' + error.message, 'error');
            console.error(error);
        }
    };
    reader.readAsArrayBuffer(file);
}

dropZoneMlFullVentas.addEventListener('click', () => fileMlFullVentas.click());
dropZoneMlFullVentas.addEventListener('dragover', (e) => { e.preventDefault(); dropZoneMlFullVentas.classList.add('drag-over'); });
dropZoneMlFullVentas.addEventListener('dragleave', () => dropZoneMlFullVentas.classList.remove('drag-over'));
dropZoneMlFullVentas.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZoneMlFullVentas.classList.remove('drag-over');
    if (e.dataTransfer.files.length) {
        fileMlFullVentas.files = e.dataTransfer.files;
        handleVentasFullFile(fileMlFullVentas);
    }
});
fileMlFullVentas.addEventListener('change', () => handleVentasFullFile(fileMlFullVentas));
inputRestockSalesDays.addEventListener('input', refrescarEstadoVentasFull);

function setupDropZoneRestock(dropZone, fileInput, statusElement, type) {
    dropZone.addEventListener('click', () => fileInput.click());
    
    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('drag-over');
    });
    
    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('drag-over');
    });
    
    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('drag-over');
        if (e.dataTransfer.files.length) {
            fileInput.files = e.dataTransfer.files;
            handleFileSelectRestock(fileInput, statusElement, type);
        }
    });

    fileInput.addEventListener('change', () => {
        if (fileInput.files.length === 0) return;
        handleFileSelectRestock(fileInput, statusElement, type);
    });
}

setupDropZoneRestock(dropZoneMlFullStock, fileMlFullStock, statusMlFullStock, 'ml-full');
setupDropZoneRestock(dropZoneSysRestock, fileSysRestock, statusSysRestock, 'sys-restock');

function handleFileSelectRestock(input, statusElement, type) {
    if (input.files.length === 0) return;
    
    const file = input.files[0];
    statusElement.textContent = file.name;
    statusElement.classList.add('uploaded');
    
    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            const data = new Uint8Array(e.target.result);
            const workbook = XLSX.read(data, { type: 'array' });
            
            let targetSheetName = workbook.SheetNames[0];
            if (type === 'ml-full') {
                if (workbook.SheetNames.includes('Resumen')) {
                    targetSheetName = 'Resumen';
                }
            }
            
            const worksheet = workbook.Sheets[targetSheetName];
            
            if (type === 'ml-full' && worksheet && worksheet['!ref']) {
                const r = XLSX.utils.decode_range(worksheet['!ref']);
                r.s.r = 0;
                r.s.c = 0;
                worksheet['!ref'] = XLSX.utils.encode_range(r);
            }
            
            const json = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
            
            if (type === 'ml-full') {
                dataMlFullStock = parseMlFullStock(json);
            } else if (type === 'sys-restock') {
                dataSysRestock = parseSysNuevos(json);
            }
            
            checkReadyRestock();
        } catch (error) {
            Swal.fire('Error', 'No se pudo leer el archivo Excel/CSV: ' + error.message, 'error');
            console.error(error);
        }
    };
    reader.readAsArrayBuffer(file);
}

function checkReadyRestock() {
    if (dataMlFullStock && dataSysRestock) {
        btnProcessRestock.disabled = false;
    }
}

btnProcessRestock.addEventListener('click', () => {
    btnProcessRestock.disabled = true;
    btnProcessRestock.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Procesando...';
    
    setTimeout(() => {
        calcularEnvíosRestock();
        renderTableRestock();
        
        resultsPanelRestock.classList.remove('hidden');
        
        btnProcessRestock.innerHTML = 'Planificar y Calcular Envíos';
        btnProcessRestock.disabled = false;
        
        Swal.fire({
            title: '¡Planificación Completada!',
            text: `Se generaron sugerencias para ${finalResultsRestock.length} modelos.`,
            icon: 'success',
        });
    }, 500);
});

// Extrae la medida de cubierta de una descripción/título.
// Soporta "195/60R15", "215 65 R16", "175/65R14", etc. Devuelve "195/60R15" o null.
function medidaDeDescRestock(desc) {
    const d = String(desc || '').toUpperCase();
    const m = d.match(/(\d{3})\s*[\/\s]\s*(\d{2})\s*(?:Z\s*)?R?\s*(\d{2})/);
    return m ? `${m[1]}/${m[2]}R${m[3]}` : null;
}

function calcularEnvíosRestock() {
    finalResultsRestock = [];

    const targetBase = parseInt(inputRestockTarget.value, 10) || 4;
    const useSales = checkboxRestockUseSales.checked;
    
    // Obtener la unión de todas las SKUs de Full y del Sistema
    const allSkus = new Set([
        ...Object.keys(dataMlFullStock),
        ...Object.keys(dataSysRestock)
    ]);
    
    let countModels = 0;

    // Si se cargó el Excel Ventas AR, las ventas salen de ahí (últimos N días) y no del Excel de Full.
    const diasVentas = diasVentasFull();
    const ventasAR = ventasPorSkuFull(diasVentas);
    ventasFullLabel = ventasAR ? `Ventas (${diasVentas} días, ML)` : 'Ventas (30 días)';
    if (thRestockVentas) thRestockVentas.textContent = ventasAR ? `Ventas (${diasVentas}d · ML)` : 'Ventas (30d)';

    allSkus.forEach(sku => {
        const mlItem = dataMlFullStock[sku] || { aptas: 0, pendientes: 0, ventas30: 0, title: '' };
        const mlAptas = mlItem.aptas;
        const mlPendientes = mlItem.pendientes;
        const mlVentas = ventasAR ? (ventasAR[String(sku).trim().toUpperCase()] || 0) : mlItem.ventas30;
        const mlTitle = mlItem.title;
        
        const mlTotal = mlAptas + mlPendientes;
        
        // Determinar stock objetivo
        const target = useSales ? Math.max(targetBase, mlVentas) : targetBase;
        const deficit = Math.max(0, target - mlTotal);
        
        let skuForSystem = sku;
        let multiplier = 1;
        
        const kitMatchPrefix = sku.match(/^KITX(\d+)-(.*)/);
        const kitMatchSuffix = sku.match(/^(.*)X(\d+)$/);
        
        if (kitMatchPrefix) {
            multiplier = parseInt(kitMatchPrefix[1], 10);
            skuForSystem = kitMatchPrefix[2];
        } else if (kitMatchSuffix) {
            multiplier = parseInt(kitMatchSuffix[2], 10);
            skuForSystem = kitMatchSuffix[1];
        }
        
        let sysStockGil = 0;
        let sysStockMarzo = 0;
        let sysStockMarzo1435 = 0;
        let sysDesc = '';
        
        if (dataSysRestock.hasOwnProperty(skuForSystem)) {
            const sysItem = dataSysRestock[skuForSystem];
            sysStockGil = sysItem.gilStock || 0;
            sysStockMarzo = sysItem.marzoStock || 0;
            sysStockMarzo1435 = sysItem.marzo1435Stock || 0;
            sysDesc = sysItem.descripcion || '';
        }
        
        // Ajustar stock local para kits
        const availGilKits = Math.floor(sysStockGil / multiplier);
        const availMarzoKits = Math.floor(sysStockMarzo / multiplier);
        const availMarzo1435Kits = Math.floor(sysStockMarzo1435 / multiplier);
        const availTotalKits = availGilKits + availMarzoKits + availMarzo1435Kits;
        
        const toSendKits = Math.min(deficit, availTotalKits);
        
        let sendGil = 0;
        let sendMarzo = 0;
        let sendMarzo1435 = 0;
        let sugerencia = '';
        let badgeClass = '';
        
        if (toSendKits === 0) {
            if (deficit === 0) {
                sugerencia = "Sin déficit (Suficiente stock)";
                badgeClass = "bg-info";
            } else {
                sugerencia = "Sin stock local disponible";
                badgeClass = "bg-danger";
            }
        } else {
            badgeClass = "bg-success";
            
            if (availGilKits >= toSendKits) {
                sendGil = toSendKits;
                sendMarzo = 0;
                sendMarzo1435 = 0;
            } else if (availMarzoKits >= toSendKits) {
                sendGil = 0;
                sendMarzo = toSendKits;
                sendMarzo1435 = 0;
            } else if (availMarzo1435Kits >= toSendKits) {
                sendGil = 0;
                sendMarzo = 0;
                sendMarzo1435 = toSendKits;
            } else {
                // Distribute: Gil first, then Marzo, then Marzo 1435
                sendGil = availGilKits;
                let remaining = toSendKits - sendGil;
                if (availMarzoKits >= remaining) {
                    sendMarzo = remaining;
                    sendMarzo1435 = 0;
                } else {
                    sendMarzo = availMarzoKits;
                    remaining -= sendMarzo;
                    sendMarzo1435 = Math.min(availMarzo1435Kits, remaining);
                }
            }
            
            const unitName = multiplier > 1 ? 'kit(s)' : 'u.';
            const parts = [];
            if (sendGil > 0) parts.push(`${sendGil} de Gil`);
            if (sendMarzo > 0) parts.push(`${sendMarzo} de Santiago Marzo`);
            if (sendMarzo1435 > 0) parts.push(`${sendMarzo1435} de Santiago Marzo 1435`);
            
            sugerencia = `Enviar ${toSendKits} ${unitName} (Mandar ${parts.join(' y ')})`;
            
            if (toSendKits < deficit) {
                sugerencia += ` - Faltan ${deficit - toSendKits} ${unitName} por falta de stock`;
                badgeClass = "bg-warning";
            }
        }
        
        finalResultsRestock.push({
            SKU: sku,
            Title: mlTitle || sysDesc || 'Sin detalle',
            Ventas: mlVentas,
            Aptas: mlAptas,
            Pendientes: mlPendientes,
            LocalGil: sysStockGil,
            LocalMarzo: sysStockMarzo,
            LocalMarzo1435: sysStockMarzo1435,
            Multiplier: multiplier,
            Deficit: deficit,
            
            // Guardar valores recomendados originales como referencia
            RecGil: sendGil,
            RecMarzo: sendMarzo,
            RecMarzo1435: sendMarzo1435,
            RecSugerencia: sugerencia,
            RecBadgeClass: badgeClass,
            
            // Selección del usuario (comienza vacía/null)
            ToSend: null,
            SendGil: 0,
            SendMarzo: 0,
            SendMarzo1435: 0,
            Sugerencia: sugerencia,
            _badgeClass: badgeClass
        });
        countModels++;
    });

    // Stock combinado de los 3 depósitos por ítem, y total por medida de cubierta.
    const stockPorMedida = {};
    finalResultsRestock.forEach(item => {
        item.StockDepositos = item.LocalGil + item.LocalMarzo + item.LocalMarzo1435;
        item.Medida = medidaDeDescRestock(item.Title);
        if (item.Medida) {
            stockPorMedida[item.Medida] = (stockPorMedida[item.Medida] || 0) + item.StockDepositos;
        }
    });
    finalResultsRestock.forEach(item => {
        item.StockMedida = item.Medida ? stockPorMedida[item.Medida] : item.StockDepositos;
    });

    recalcularEstadisticasGlobalesRestock();
}
 
function renderTableRestock() {
    resultsBodyRestock.innerHTML = '';
    
    // Ordenar de mayor a menor según el stock local total
    finalResultsRestock.sort((a, b) => (b.LocalGil + b.LocalMarzo + b.LocalMarzo1435) - (a.LocalGil + a.LocalMarzo + a.LocalMarzo1435));
    
    finalResultsRestock.forEach(item => {
        const tr = document.createElement('tr');
        
        const localDisplay = `Gil: ${item.LocalGil} | Marzo: ${item.LocalMarzo} | 1435: ${item.LocalMarzo1435}`;
        const mlDisplay = item.Multiplier > 1 
            ? `${item.Aptas} <span style="font-size: 0.8rem; color: var(--text-secondary);">(x${item.Multiplier})</span>`
            : item.Aptas;
            
        // Mostrar vacío si ToSend es null
        const displayVal = item.ToSend === null ? '' : item.ToSend;
            
        tr.innerHTML = `
            <td><strong>${item.SKU}</strong></td>
            <td><span style="font-size: 0.85rem; color: var(--text-secondary);">${item.Title}</span></td>
            <td style="text-align: center;">${item.Ventas}</td>
            <td style="text-align: center;">${mlDisplay}</td>
            <td style="text-align: center;">${item.Pendientes}</td>
            <td style="text-align: center; font-size: 0.9rem; color: var(--text-secondary);">${localDisplay}</td>
            <td style="text-align: center;">
                <input type="number" min="0" value="${displayVal}" placeholder="0" class="restock-qty-input" data-sku="${item.SKU}" style="width: 70px; padding: 0.25rem; border-radius: 6px; border: 1px solid var(--border-color); background: var(--bg-primary); color: var(--text-primary); text-align: center; font-family: inherit; font-weight: bold; border-color: var(--linea);">
            </td>
            <td><span class="status-badge ${item._badgeClass}" id="badge-${item.SKU.replace(/[^a-zA-Z0-9]/g, '_')}">${item.Sugerencia}</span></td>
        `;
        
        resultsBodyRestock.appendChild(tr);
    });
}

// Registrar listener delegado para cambios manuales en la cantidad a enviar
resultsBodyRestock.addEventListener('input', (e) => {
    if (e.target.classList.contains('restock-qty-input')) {
        const sku = e.target.dataset.sku;
        const val = parseInt(e.target.value, 10);
        const newVal = isNaN(val) || val < 0 ? null : val;
        
        actualizarCantidadSugerida(sku, newVal);
    }
});

function actualizarCantidadSugerida(sku, newVal) {
    const item = finalResultsRestock.find(x => x.SKU === sku);
    if (!item) return;
    
    item.ToSend = newVal;
    
    const multiplier = item.Multiplier;
    const availGilKits = Math.floor(item.LocalGil / multiplier);
    const availMarzoKits = Math.floor(item.LocalMarzo / multiplier);
    const availMarzo1435Kits = Math.floor(item.LocalMarzo1435 / multiplier);
    const totalAvailKits = availGilKits + availMarzoKits + availMarzo1435Kits;
    
    let sendGil = 0;
    let sendMarzo = 0;
    let sendMarzo1435 = 0;
    let sugerencia = '';
    let badgeClass = '';
    
    if (newVal === null) {
        // Si está vacío, restaurar recomendación original
        sendGil = item.RecGil;
        sendMarzo = item.RecMarzo;
        sendMarzo1435 = item.RecMarzo1435;
        sugerencia = item.RecSugerencia;
        badgeClass = item.RecBadgeClass;
    } else if (newVal === 0) {
        sugerencia = "No enviar";
        badgeClass = "bg-info";
    } else {
        badgeClass = "bg-success";
        
        if (availGilKits >= newVal) {
            sendGil = newVal;
            sendMarzo = 0;
            sendMarzo1435 = 0;
        } else if (availMarzoKits >= newVal) {
            sendGil = 0;
            sendMarzo = newVal;
            sendMarzo1435 = 0;
        } else if (availMarzo1435Kits >= newVal) {
            sendGil = 0;
            sendMarzo = 0;
            sendMarzo1435 = newVal;
        } else {
            // Distribute: Gil first, then Marzo, then Marzo 1435
            sendGil = availGilKits;
            let remaining = newVal - sendGil;
            if (availMarzoKits >= remaining) {
                sendMarzo = remaining;
                sendMarzo1435 = 0;
            } else {
                sendMarzo = availMarzoKits;
                remaining -= sendMarzo;
                sendMarzo1435 = Math.min(availMarzo1435Kits, remaining);
            }
        }
        
        const unitName = multiplier > 1 ? 'kit(s)' : 'u.';
        const parts = [];
        if (sendGil > 0) parts.push(`${sendGil} de Gil`);
        if (sendMarzo > 0) parts.push(`${sendMarzo} de Santiago Marzo`);
        if (sendMarzo1435 > 0) parts.push(`${sendMarzo1435} de Santiago Marzo 1435`);
        
        if (parts.length > 0) {
            sugerencia = `Enviar ${newVal} ${unitName} (Mandar ${parts.join(' y ')})`;
        } else {
            sugerencia = `Enviar ${newVal} ${unitName} (Falta stock local)`;
        }
        
        const totalSentKits = sendGil + sendMarzo + sendMarzo1435;
        if (totalSentKits < newVal) {
            sugerencia += ` - Faltan ${newVal - totalSentKits} ${unitName} localmente`;
            badgeClass = "bg-warning";
        }
    }
    
    if (newVal === null) {
        item.SendGil = 0;
        item.SendMarzo = 0;
        item.SendMarzo1435 = 0;
        item.Sugerencia = item.RecSugerencia;
        item._badgeClass = item.RecBadgeClass;
    } else {
        item.SendGil = sendGil;
        item.SendMarzo = sendMarzo;
        item.SendMarzo1435 = sendMarzo1435;
        item.Sugerencia = sugerencia;
        item._badgeClass = badgeClass;
    }
    
    // Actualizar el DOM de la fila directamente
    const cleanSkuId = sku.replace(/[^a-zA-Z0-9]/g, '_');
    const badgeEl = document.getElementById(`badge-${cleanSkuId}`);
    if (badgeEl) {
        badgeEl.textContent = item.Sugerencia;
        badgeEl.className = `status-badge ${item._badgeClass}`;
    }
    
    // Recalcular estadísticas globales
    recalcularEstadisticasGlobalesRestock();
}

function recalcularEstadisticasGlobalesRestock() {
    let totalSend = 0;
    let totalGil = 0;
    let totalMarzo = 0;
    let totalMarzo1435 = 0;
    let countModels = 0;
    
    finalResultsRestock.forEach(item => {
        if (item.ToSend > 0) {
            totalSend += item.ToSend * item.Multiplier;
            totalGil += item.SendGil * item.Multiplier;
            totalMarzo += item.SendMarzo * item.Multiplier;
            totalMarzo1435 += item.SendMarzo1435 * item.Multiplier;
            countModels++;
        }
    });
    
    statsRestock.models.textContent = countModels;
    statsRestock.total.textContent = totalSend;
    statsRestock.gil.textContent = totalGil;
    statsRestock.marzo.textContent = totalMarzo;
    statsRestock.marzo1435.textContent = totalMarzo1435;
}

btnDownloadRestock.addEventListener('click', () => {
    const positiveResults = finalResultsRestock.filter(item => item.ToSend > 0);
    
    if (positiveResults.length === 0) {
        Swal.fire({
            title: 'Sin elementos',
            text: 'No has ingresado ninguna unidad a enviar todavía.',
            icon: 'warning',
        });
        return;
    }
    
    const excelData = positiveResults.map(item => {
        return {
            'SKU': item.SKU,
            'Detalle del Producto': item.Title,
            'Medida': item.Medida || '',
            [ventasFullLabel]: item.Ventas,
            'Stock en Full (Apto)': item.Aptas,
            'En camino (Pendiente)': item.Pendientes,
            'Stock Depósitos (Gil+Marzo+1435)': item.StockDepositos,
            'Stock Total de la Medida': item.StockMedida,
            'Cantidad a Enviar': item.ToSend,
            'Distribución de Origen': item.Sugerencia
        };
    });

    const ws = XLSX.utils.json_to_sheet(excelData);

    const wscols = [
        {wch: 15}, // SKU
        {wch: 45}, // Detalle
        {wch: 14}, // Medida
        {wch: 15}, // Ventas
        {wch: 20}, // Apto
        {wch: 20}, // Camino
        {wch: 28}, // Stock Depósitos (combinado)
        {wch: 22}, // Stock Total de la Medida
        {wch: 20}, // Cantidad a Enviar
        {wch: 55}  // Sugerencia
    ];
    ws['!cols'] = wscols;

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Plan de Envío Full");
    
    const dateStr = new Date().toISOString().split('T')[0];
    XLSX.writeFile(wb, `Plan_Envio_Full_${dateStr}.xlsx`);
});

// =============================================
// --- MÓDULO PEDIDOS (Reposición de Stock) ---
// =============================================

(function() {
    const dropPriceList   = document.getElementById('pedidos-drop-pricelist');
    const dropOportun     = document.getElementById('pedidos-drop-oportunidades');
    const dropSales   = document.getElementById('pedidos-drop-sales');
    const dropSalesMl = document.getElementById('pedidos-drop-sales-ml');
    const dropStock   = document.getElementById('pedidos-drop-stock');
    const filePriceList    = document.getElementById('pedidos-file-pricelist');
    const fileOportun      = document.getElementById('pedidos-file-oportunidades');
    const fileSales   = document.getElementById('pedidos-file-sales');
    const fileSalesMl = document.getElementById('pedidos-file-sales-ml');
    const fileStock   = document.getElementById('pedidos-file-stock');
    const statusPriceList  = document.getElementById('pedidos-status-pricelist');
    const statusOportun    = document.getElementById('pedidos-status-oportunidades');
    const statusSales = document.getElementById('pedidos-status-sales');
    const statusSalesMl = document.getElementById('pedidos-status-sales-ml');
    const statusStock = document.getElementById('pedidos-status-stock');
    const mesesInput  = document.getElementById('pedidos-meses');
    const resultsPanel= document.getElementById('pedidos-results-panel');
    const resultsBody = document.getElementById('pedidos-results-body');
    const btnDownload = document.getElementById('pedidos-btn-download');
    const descListaInputs  = ['pedidos-desc-l1','pedidos-desc-l2','pedidos-desc-l3','pedidos-desc-l4','pedidos-desc-l5'].map(id => document.getElementById(id));
    const descOportInputs  = ['pedidos-desc-o1','pedidos-desc-o2'].map(id => document.getElementById(id));

    let salesMap = null;   // Map: sku -> { sku, descripcion, unidades }
    let salesMLMap = null; // Map: sku -> { sku, descripcion, unidades }  (export ML, opcional, complementa al reporte de ventas)
    let stockMap = null;   // Map: sku -> { sku, descripcion, cgil, sMarzo, sMarzo1435, full, enCamino, costo }
    let priceListMap = new Map();   // sku -> { sku, marca, medida, modelo, precioBase, fuente }
    let offersBySku   = new Map();  // sku -> { precioBase, medida, modelo, fuente }  (Oportunidades)
    let salesPeriodMonths = null;   // meses cubiertos por el reporte de ventas cargado (calculado de las fechas)
    let pedidosResults = [];

    // --- HELPERS ---
    function norm(s) {
        return String(s === undefined || s === null ? '' : s).toLowerCase().trim().normalize('NFD').replace(/[̀-ͯ]/g, '');
    }

    function cleanSkuP(raw) {
        if (raw === undefined || raw === null) return '';
        let s = String(raw).trim();
        if (s.startsWith("'")) s = s.substring(1);
        s = s.trim().split('.')[0].split(',')[0];
        return s;
    }

    function descuentoCombinado(inputs) {
        let f = 1;
        inputs.forEach(inp => {
            const v = inp ? parseFloat(inp.value) : NaN;
            f *= (isNaN(v) || v <= 0) ? 1 : v;
        });
        return f;
    }

    // --- MEDIDA: parseo para poder ordenar numéricamente (205/60R16, 11R22.5, 7.50-16...) ---
    function parseMedidaOrden(medida) {
        if (!medida) return null;
        const s = String(medida);
        const m = s.match(/(\d+(?:\.\d+)?)\s*\/?\s*(\d+(?:\.\d+)?)?\s*R\s*(\d+(?:\.\d+)?)/i) || s.match(/(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)/);
        if (!m) return null;
        if (m.length === 4) return { ancho: parseFloat(m[1]) || 0, perfil: parseFloat(m[2]) || 0, llanta: parseFloat(m[3]) || 0 };
        return { ancho: parseFloat(m[1]) || 0, perfil: 0, llanta: parseFloat(m[2]) || 0 };
    }
    function compararMedida(a, b) {
        const pa = parseMedidaOrden(a), pb = parseMedidaOrden(b);
        if (!pa && !pb) return 0;
        if (!pa) return 1;
        if (!pb) return -1;
        return (pa.ancho - pb.ancho) || (pa.perfil - pb.perfil) || (pa.llanta - pb.llanta);
    }

    // --- KITS: un kit son N unidades del mismo neumático base ---
    // "kitx2-60700" -> { sku:"60700", mult:2 }   ·   "60700X2" -> { sku:"60700", mult:2 }
    // (mismos formatos que manejan los otros módulos de la app)
    function resolverKit(rawSku) {
        const s = String(rawSku || '');
        let m = s.match(/^kitx(\d+)-(.+)$/i);
        if (m) return { sku: cleanSkuP(m[2]), mult: parseInt(m[1], 10) || 1 };
        m = s.match(/^(.+)x(\d+)$/i);
        if (m) return { sku: cleanSkuP(m[1]), mult: parseInt(m[2], 10) || 1 };
        return { sku: s, mult: 1 };
    }

    function fmt(n) {
        return n.toLocaleString('es-AR', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
    }

    // --- FILTRO: SOLO NEUMÁTICOS ---
    // Se necesitan las dos señales por separado, porque ninguna cubre todo el catálogo:
    // "Kit De 2 Neumáticos Kumho Es31 P 88 T" no trae medida, y
    // "Scorpion Zero 255/55r18 All Season" no trae la palabra.
    // La categoría del reporte de stock no sirve: hay neumáticos cargados en ACCESORIOS y en SIN CATEGORIA.
    const RX_NEUM_PALABRA = /neum|cubierta/i;
    const RX_NEUM_MEDIDA = [
        /\d{3}\s*\/\s*\d{2}\s*(z\s*)?r?\s*\d{2}(\.\d)?/i,   // 195/65R15 · 175/65 R15 · 215/75R17.5 · Lt285/75r16
        /\d{3}\s+\d{2}\s+(z\s*)?r\s*\d{2}/i,                // 205 55 R16 · 195 75 R16c · 195 55 Z R16
        /\d{3}\s*r\s*\d{2}c?\b/i,                           // 195 R14 · 195r15c  (carga, sin perfil)
        /\d{2}\s*x\s*\d{1,2}(\.\d+)?\s*(lt\s*)?r\s*\d{2}/i, // 31X10.50 R15LT · 31X10.50 LT R15  (la R evita "5w40 X 4l")
        /\d\.\d{2}\s*r\s*\d{2}/i,                           // 5.00r12 · 5.00 R12
        /\d\.\d{2}\s*-\s*\d{2}\b/                           // 7.50-16            (convencional)
    ];

    function esNeumatico() {
        for (const txt of arguments) {
            if (!txt) continue;
            const s = String(txt);
            if (RX_NEUM_PALABRA.test(s)) return true;
            if (RX_NEUM_MEDIDA.some(rx => rx.test(s))) return true;
        }
        return false;
    }

    // --- REDONDEO DE COMPRA ---
    // Nunca menos de 4 unidades; por debajo de 10 se redondea al par superior;
    // de 10 en adelante, al múltiplo de 10 superior.
    const MIN_PEDIDO = 4;

    function redondearPedido(n) {
        if (n <= 0) return 0;
        if (n <= MIN_PEDIDO) return MIN_PEDIDO;
        if (n < 10) return n % 2 === 0 ? n : n + 1;
        return Math.ceil(n / 10) * 10;
    }

    // --- MEDIDA + MODELO desde una descripción de neumático ---
    // Se usa para cruzar ofertas cuyo SKU de proveedor no coincide con el del stock.
    // Ej: "205/60R16 FM601 92V FIREMAX" -> { medida:"205/60R16", modelo:"FM601" }
    const RX_MODELO = /\b(FM\d{3}|KT\d{3,4}|ES\d{2}|HS\d{2}|TH\d{3}|TA\d{2}|TE\d{3}|TR\d{3}|HP\d{2}|PS\d{2,3}|PC\d{2}|KC\d{2}|MT\d{2}|DH\d{2}|DS[A-Z]?\d{2}|DU\w\d{2}|DL\d{2}|W\d{2}|T\d{2}|G\d{3})\b/i;
    function medidaModelo(desc) {
        const d = String(desc || '').toUpperCase();
        const m = d.match(/(\d{3})\s*\/\s*(\d{2})\s*(?:Z\s*)?R?\s*(\d{2})/);
        const medida = m ? `${m[1]}/${m[2]}R${m[3]}` : null;
        const mod = d.match(RX_MODELO);
        return { medida, modelo: mod ? mod[1].toUpperCase() : null };
    }

    // --- DIBUJO: lisa (calle/highway) vs taco (todoterreno AT/MT) ---
    // Una misma medida puede tener los dos tipos (ej. 265/65R17 lisa y con tacos) y no son
    // intercambiables. Se detecta por la descripción. Si dice HT/HP (Highway) es lisa aunque
    // el nombre suene offroad (ej. "Wrangler Fortitude HT").
    const RX_TACO = /(\bA\/?T\b|\bM\/?T\b|\bR\/?T\b|ALL\s*TERRAIN|\bMUD\b|\bATR\b|\bAT\d{1,2}\b|\bMT\d{1,2}\b|\bKL7\d\b|\bFM501\b|\bFM523\b|\bG01[58]\b|GEOLANDAR|WRANGLER|OPEN\s*COUNTRY\s*A|ROAD\s*VENTURE|\bTR292\b)/i;
    const RX_HIGHWAY = /(\bH\/?T\b|\bH\/?P\b)/i;
    function dibujoDeDesc(desc) {
        const d = String(desc || '');
        if (!d) return '';
        return (RX_TACO.test(d) && !RX_HIGHWAY.test(d)) ? 'Taco' : 'Lisa';
    }

    // El pedido es para el proveedor Guerrini, que solo vende estas marcas: no se recomienda
    // comprar ninguna otra (Pirelli, Continental, Nexen, etc.), aunque falte stock.
    const RX_GUERRINI = /\b(KUMHO|KHUMO|FIREMAX|TRIANGLE|KPATOS|DOUBLE\s*STAR|MARSHALL?)\b/i;
    function esMarcaGuerrini(marca, desc) {
        return RX_GUERRINI.test(String(marca || '')) || RX_GUERRINI.test(String(desc || ''));
    }

    // Etiqueta corta del origen de la oferta a partir del nombre de archivo ("...GRUPOA..." -> "Grupo A").
    function etiquetaFuente(fuente) {
        const f = String(fuente || '').toUpperCase();
        const m = f.match(/GRUPO\s*([A-Z])/);
        if (m) return 'Grupo ' + m[1];
        return String(fuente || '').replace(/\.[^.]+$/, '');
    }

    // --- DROP ZONE SETUP ---
    function setupPedidosZone(dropZone, fileInput, onFile) {
        dropZone.addEventListener('click', () => fileInput.click());
        dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
        dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
        dropZone.addEventListener('drop', e => {
            e.preventDefault();
            dropZone.classList.remove('drag-over');
            if (e.dataTransfer.files.length) onFile(e.dataTransfer.files[0]);
        });
        fileInput.addEventListener('change', () => {
            if (fileInput.files.length) onFile(fileInput.files[0]);
        });
    }

    // Las zonas de lista de precios y oportunidades aceptan varios archivos a la vez.
    function setupMultiZone(dropZone, fileInput, onFiles) {
        dropZone.addEventListener('click', () => fileInput.click());
        dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
        dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
        dropZone.addEventListener('drop', e => {
            e.preventDefault();
            dropZone.classList.remove('drag-over');
            if (e.dataTransfer.files.length) onFiles(e.dataTransfer.files);
        });
        fileInput.addEventListener('change', () => {
            if (fileInput.files.length) onFiles(fileInput.files);
        });
    }

    setupPedidosZone(dropSales, fileSales, handleSalesFile);
    setupMultiZone(dropSalesMl, fileSalesMl, handleSalesMLFiles);
    setupPedidosZone(dropStock, fileStock, handleStockFile);
    setupMultiZone(dropPriceList, filePriceList, handlePriceListFiles);
    setupMultiZone(dropOportun, fileOportun, handleOportunidadesFiles);
    descListaInputs.concat(descOportInputs).forEach(inp => {
        if (!inp) return;
        inp.addEventListener('input', () => { if (priceListMap.size > 0) calcAndRender(); });
    });

    // --- SKU de proveedor: puede venir con separador de miles ("60.698") -> normalizar a "60698" ---
    function cleanSkuProveedor(raw) {
        let s = String(raw === undefined || raw === null ? '' : raw).trim();
        if (s.startsWith("'")) s = s.substring(1);
        if (/^\d{1,3}(\.\d{3})+$/.test(s)) return s.replace(/\./g, '');   // 60.698 -> 60698
        return cleanSkuP(s);
    }

    // Convierte un valor de celda "Fecha" (string ISO, Date o serial de Excel) a Date.
    function parseFechaCell(v) {
        if (v === undefined || v === null || v === '') return null;
        if (v instanceof Date) return isNaN(v.getTime()) ? null : v;
        if (typeof v === 'number') {
            const d = new Date(Math.round((v - 25569) * 86400 * 1000));
            return isNaN(d.getTime()) ? null : d;
        }
        const s = String(v).trim();
        const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
        const d = new Date(s);
        return isNaN(d.getTime()) ? null : d;
    }

    // --- PARSE VENTAS (reporte_ventas: Fecha, Tipo, Código, Descripción, Categoría, Canal, Cantidad, Subtotal) ---
    // Solo se toman las filas cuya Categoría contiene "radial" (neumáticos de auto/camioneta/camión).
    function handleSalesFile(file) {
        statusSales.textContent = 'Procesando...';
        const reader = new FileReader();
        reader.onload = function(e) {
            try {
                const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                const wsName = wb.SheetNames.find(n => norm(n).includes('datos')) || wb.SheetNames[0];
                const ws = wb.Sheets[wsName];
                const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

                let headerIdx = 0, fechaIdx = 0, skuIdx = 2, descIdx = 3, catIdx = 4, cantIdx = 6;
                for (let i = 0; i < Math.min(rows.length, 10); i++) {
                    const row = rows[i];
                    if (!row || !Array.isArray(row)) continue;
                    const cols = Array.from(row).map(norm);
                    const tSku  = cols.findIndex(c => c.includes('codigo'));
                    const tCat  = cols.findIndex(c => c.includes('categoria'));
                    const tCant = cols.findIndex(c => c.includes('cantidad'));
                    if (tSku !== -1 && tCat !== -1 && tCant !== -1) {
                        headerIdx = i; skuIdx = tSku; catIdx = tCat; cantIdx = tCant;
                        const tFecha = cols.findIndex(c => c.includes('fecha'));
                        if (tFecha !== -1) fechaIdx = tFecha;
                        const tDesc = cols.findIndex(c => c.includes('descripcion'));
                        if (tDesc !== -1) descIdx = tDesc;
                        break;
                    }
                }

                salesMap = new Map();
                let totalUnits = 0, minFecha = null, maxFecha = null, filas = 0;
                for (let i = headerIdx + 1; i < rows.length; i++) {
                    const row = rows[i];
                    if (!row || row.length === 0) continue;
                    const categoria = String(row[catIdx] || '');
                    if (!/radial/i.test(categoria)) continue;
                    const rawSku = cleanSkuP(row[skuIdx]);
                    if (!rawSku) continue;
                    const cant = parseFloat(row[cantIdx]) || 0;
                    if (cant === 0) continue;
                    // Un kit se contabiliza como (unidades × N) del neumático base.
                    const { sku, mult } = resolverKit(rawSku);
                    const units = cant * mult;
                    const desc  = String(row[descIdx] !== undefined ? row[descIdx] : '').trim();
                    totalUnits += units;
                    filas++;
                    const fecha = parseFechaCell(row[fechaIdx]);
                    if (fecha) { if (!minFecha || fecha < minFecha) minFecha = fecha; if (!maxFecha || fecha > maxFecha) maxFecha = fecha; }
                    const ex = salesMap.get(sku);
                    if (ex) { ex.unidades += units; if (!ex.descripcion && desc) ex.descripcion = desc; }
                    else salesMap.set(sku, { sku, descripcion: desc, unidades: units });
                }
                // Netear devoluciones: una fila negativa no puede dejar a un SKU con ventas negativas.
                salesMap.forEach(v => { v.unidades = Math.max(0, v.unidades); });

                if (minFecha && maxFecha) {
                    const dias = Math.max(1, Math.round((maxFecha - minFecha) / 86400000) + 1);
                    salesPeriodMonths = Math.max(0.5, dias / 30.4368);
                } else {
                    salesPeriodMonths = 2;
                }

                dropSales.classList.add('drag-over');
                statusSales.textContent = `✓ ${file.name} — ${salesMap.size} SKUs, ${fmt(totalUnits)} uds. (${salesPeriodMonths.toFixed(1)}m)`;
                statusSales.classList.add('uploaded');
                tryRenderPedidos();
            } catch(err) {
                console.error(err);
                Swal.fire('Error', 'No se pudo leer el reporte de ventas: ' + err.message, 'error');
                statusSales.textContent = 'Error al leer';
            }
        };
        reader.readAsArrayBuffer(file);
    }

    // --- PARSE VENTAS MERCADO LIBRE (opcional, complementa al reporte de ventas) ---
    // El layout de columnas de este export cambia entre descargas de ML (agrega/mueve columnas);
    // se detectan por nombre, no por posición fija. Se descartan filas con Estado de cancelación o
    // devolución para no inflar la demanda real con ventas que no se concretaron.
    const RX_ESTADO_DESCARTAR = /cancela|devoluci/i;
    // Acepta varias cuentas de ML a la vez (ej. 2 cuentas). Cada archivo es una cuenta distinta:
    // las ventas de un mismo SKU se SUMAN entre cuentas para reflejar la demanda total en ML.
    // Se reinicia con cada tanda: arrastrá los 2 archivos juntos (o seleccionalos en un solo paso).
    function handleSalesMLFiles(fileList) {
        const files = Array.from(fileList);
        statusSalesMl.textContent = 'Procesando...';
        salesMLMap = new Map();
        let done = 0, cuentas = 0, totalUnits = 0, descartadas = 0, errores = 0;

        files.forEach(file => {
            const reader = new FileReader();
            reader.onload = function(e) {
                try {
                    const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                    const ws = wb.Sheets[wb.SheetNames[0]];
                    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

                    let headerIdx = 5, skuIdx = 22, descIdx = 24, unitsIdx = 6, estadoIdx = 2;
                    for (let i = 0; i < Math.min(rows.length, 15); i++) {
                        const row = rows[i];
                        if (!row || !Array.isArray(row)) continue;
                        const cols = Array.from(row).map(norm);
                        const tSku   = cols.findIndex(c => c === 'sku');
                        const tUnits = cols.findIndex(c => c === 'unidades');
                        if (tSku !== -1 && tUnits !== -1) {
                            headerIdx = i; skuIdx = tSku; unitsIdx = tUnits;
                            const tEstado = cols.findIndex(c => c === 'estado');
                            if (tEstado !== -1) estadoIdx = tEstado;
                            const tDesc = cols.findIndex(c => c.includes('titulo de la publicacion'));
                            if (tDesc !== -1) descIdx = tDesc;
                            break;
                        }
                    }

                    for (let i = headerIdx + 1; i < rows.length; i++) {
                        const row = rows[i];
                        if (!row || row.length === 0) continue;
                        const estado = String(row[estadoIdx] !== undefined ? row[estadoIdx] : '');
                        if (RX_ESTADO_DESCARTAR.test(estado)) { descartadas++; continue; }
                        const rawSku = cleanSkuP(row[skuIdx]);
                        if (!rawSku) continue;
                        const soldUnits = parseFloat(row[unitsIdx]) || 0;
                        if (soldUnits <= 0) continue;
                        const desc  = String(row[descIdx] !== undefined ? row[descIdx] : '').trim();
                        // Este export no tiene columna de categoría (a diferencia del reporte de ventas):
                        // se filtra por título para no mezclar baterías, filtros, etc. de la misma cuenta de ML.
                        if (!esNeumatico(desc)) continue;
                        const { sku, mult } = resolverKit(rawSku);
                        const units = soldUnits * mult;
                        totalUnits += units;
                        const ex = salesMLMap.get(sku);
                        if (ex) { ex.unidades += units; if (!ex.descripcion && desc) ex.descripcion = desc; }
                        else salesMLMap.set(sku, { sku, descripcion: desc, unidades: units });
                    }
                    cuentas++;
                } catch(err) {
                    console.error('Ventas ML ' + file.name, err);
                    errores++;
                } finally {
                    done++;
                    if (done === files.length) finalizeSalesML(cuentas, totalUnits, descartadas, errores);
                }
            };
            reader.onerror = function() { done++; errores++; if (done === files.length) finalizeSalesML(cuentas, totalUnits, descartadas, errores); };
            reader.readAsArrayBuffer(file);
        });
    }

    function finalizeSalesML(cuentas, totalUnits, descartadas, errores) {
        if (cuentas === 0 && errores > 0) {
            Swal.fire('Error', 'No se pudo leer el/los Excel de ventas de Mercado Libre.', 'error');
            statusSalesMl.textContent = 'Error al leer';
            return;
        }
        dropSalesMl.classList.add('drag-over');
        statusSalesMl.textContent = `✓ ${cuentas} cuenta/s — ${salesMLMap.size} SKUs, ${fmt(totalUnits)} uds.`
            + (descartadas ? ` (${descartadas} canceladas/devueltas descartadas)` : '')
            + (errores ? ` (${errores} archivo/s con error)` : '');
        statusSalesMl.classList.add('uploaded');
        tryRenderPedidos();
    }

    // --- PARSE STOCK ---
    function handleStockFile(file) {
        statusStock.textContent = 'Procesando...';
        const reader = new FileReader();
        reader.onload = function(e) {
            try {
                const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                const ws = wb.Sheets[wb.SheetNames[0]];
                const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

                let headerIdx = 0, skuIdx = 1, descIdx = 2;
                let cgilIdx = 5, sMarzoIdx = 6, sMarzo1435Idx = 7, fullIdx = 8, caminoIdx = -1, costIdx = 9;

                for (let i = 0; i < Math.min(rows.length, 15); i++) {
                    const row = rows[i];
                    if (!row || !Array.isArray(row)) continue;
                    const cols = Array.from(row).map(c => String(c || '').toLowerCase().trim());
                    const tSku = cols.findIndex(c => c === 'sku' || c === 'código' || c === 'codigo');
                    if (tSku !== -1) {
                        headerIdx = i; skuIdx = tSku;
                        const tDesc  = cols.findIndex(c => c && (c.includes('descripción') || c.includes('descripcion') || c.includes('detalle') || c.includes('nombre') || c.includes('producto')));
                        if (tDesc !== -1) descIdx = tDesc;
                        const tCgil  = cols.findIndex(c => c && (c.includes('coronel') || c.includes('cgil') || c.includes('c. gil')));
                        if (tCgil !== -1) cgilIdx = tCgil;
                        const tSm    = cols.findIndex(c => c && c.includes('santiago marzo') && !c.includes('1435'));
                        if (tSm !== -1) sMarzoIdx = tSm;
                        const tSm14  = cols.findIndex(c => c && (c.includes('santiago marzo 1435') || c.includes('1435')));
                        if (tSm14 !== -1) sMarzo1435Idx = tSm14;
                        const tFull  = cols.findIndex(c => c && (c.includes('full') || c.includes('ml full')));
                        if (tFull !== -1) fullIdx = tFull;
                        // "En camino" = mercadería que ya está por recibirse (col J en el stock_todo).
                        const tCamino = cols.findIndex(c => c && (c.includes('en camino') || c.includes('camino') || c.includes('recibir') || c.includes('transito') || c.includes('tránsito') || c.includes('pendiente')));
                        if (tCamino !== -1) caminoIdx = tCamino;
                        const tCost  = cols.findIndex(c => c && (c.includes('costo') || c === 'cost'));
                        if (tCost !== -1) costIdx = tCost;
                        break;
                    }
                }

                stockMap = new Map();
                for (let i = headerIdx + 1; i < rows.length; i++) {
                    const row = rows[i];
                    if (!row || row.length === 0) continue;
                    const sku = cleanSkuP(row[skuIdx]);
                    if (!sku) continue;
                    const desc       = String(row[descIdx] !== undefined ? row[descIdx] : '').trim();
                    const cgil       = parseInt(row[cgilIdx])       || 0;
                    const sMarzo     = parseInt(row[sMarzoIdx])     || 0;
                    const sMarzo1435 = parseInt(row[sMarzo1435Idx]) || 0;
                    const full       = parseInt(row[fullIdx])       || 0;
                    const enCamino   = caminoIdx !== -1 ? (parseInt(row[caminoIdx]) || 0) : 0;
                    const costo      = parseFloat(row[costIdx])     || 0;
                    const ex = stockMap.get(sku);
                    if (ex) { ex.cgil += cgil; ex.sMarzo += sMarzo; ex.sMarzo1435 += sMarzo1435; ex.full += full; ex.enCamino += enCamino; }
                    else stockMap.set(sku, { sku, descripcion: desc, cgil, sMarzo, sMarzo1435, full, enCamino, costo });
                }

                statusStock.textContent = `✓ ${file.name} — ${stockMap.size} SKUs en stock.`;
                statusStock.classList.add('uploaded');
                tryRenderPedidos();
            } catch(err) {
                console.error(err);
                Swal.fire('Error', 'No se pudo leer el archivo de stock: ' + err.message, 'error');
                statusStock.textContent = 'Error al leer';
            }
        };
        reader.readAsArrayBuffer(file);
    }

    // La marca sale del nombre de la hoja, que a veces trae un sufijo del proveedor ("DOUBLESTAR_PCR").
    // Se saca ese sufijo (si está; algunos meses puede no venir) y se deja en formato lindo: "Doublestar".
    function limpiarMarcaHoja(sheetName) {
        let s = String(sheetName || '').trim();
        s = s.replace(/[_\s-]*pcr\s*$/i, '').trim();                          // quita "_PCR" del final si existe
        return s.replace(/\S+/g, w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());  // Title Case
    }

    // --- PARSE LISTA DE PRECIOS (uno o varios excels, 1 hoja por marca) ---
    // Columnas por hoja: Codigo, Sección, Perfil, Tipo, Llanta, Diseño, Telas, PRECIO.
    // La marca sale del nombre de la hoja. Se ignoran las hojas sin ese encabezado (portada, hojas de costos internas, etc.)
    function handlePriceListFiles(fileList) {
        const files = Array.from(fileList);
        statusPriceList.textContent = 'Procesando...';
        let done = 0, totalNuevas = 0, hojasOk = 0, errores = 0;

        files.forEach(file => {
            const reader = new FileReader();
            reader.onload = function(e) {
                try {
                    const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                    wb.SheetNames.forEach(sheetName => {
                        const ws = wb.Sheets[sheetName];
                        const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

                        let hIdx = -1, codIdx = -1, seccIdx = -1, perfilIdx = -1, llantaIdx = -1, disenoIdx = -1, precioIdx = -1;
                        for (let i = 0; i < Math.min(rows.length, 12); i++) {
                            const row = rows[i];
                            if (!row || !Array.isArray(row)) continue;
                            const cols = Array.from(row).map(norm);
                            const tCod = cols.findIndex(c => c.includes('codigo'));
                            const tPre = cols.findIndex(c => c.startsWith('precio'));
                            if (tCod !== -1 && tPre !== -1) {
                                hIdx = i; codIdx = tCod; precioIdx = tPre;
                                // Algunas hojas (ej. Doublestar) usan otros nombres: SIZE (medida junta "165/70"),
                                // RIM (llanta) y PTTN (diseño) en vez de Sección/Llanta/Diseño.
                                seccIdx   = cols.findIndex(c => c.startsWith('secc') || c.startsWith('size') || c.startsWith('medida'));
                                perfilIdx = cols.findIndex(c => c.startsWith('perfil'));
                                llantaIdx = cols.findIndex(c => c.startsWith('llant') || c.startsWith('rim') || c.startsWith('rodado'));
                                disenoIdx = cols.findIndex(c => c.startsWith('diseno') || c.startsWith('pttn') || c.startsWith('dibujo'));
                                break;
                            }
                        }
                        if (hIdx === -1) return;   // hoja sin lista de precios (portada, hoja de costos, etc.)

                        const marca = limpiarMarcaHoja(sheetName);
                        let nuevas = 0;
                        for (let i = hIdx + 1; i < rows.length; i++) {
                            const row = rows[i];
                            if (!row || row.length === 0) continue;
                            const sku = cleanSkuProveedor(row[codIdx]);
                            if (!sku || !/\d/.test(sku)) continue;
                            const precioBase = parseFloat(row[precioIdx]) || 0;
                            if (precioBase <= 0) continue;
                            // La sección puede venir sola ("165") o junta con el perfil en la columna SIZE ("165/70").
                            let secc = '', perfil = '';
                            if (seccIdx !== -1) {
                                const raw = String(row[seccIdx] !== undefined ? row[seccIdx] : '').trim();
                                if (raw.includes('/')) {
                                    const parts = raw.split('/');
                                    secc   = parts[0].trim().split('.')[0];
                                    perfil = (parts[1] || '').trim().split('.')[0];
                                } else {
                                    secc = raw.split('.')[0];
                                }
                            }
                            if (!perfil && perfilIdx !== -1) perfil = String(row[perfilIdx] !== undefined ? row[perfilIdx] : '').trim().split('.')[0];
                            const llanta = llantaIdx !== -1 ? String(row[llantaIdx] !== undefined ? row[llantaIdx] : '').trim() : '';
                            const modelo = disenoIdx !== -1 ? String(row[disenoIdx] !== undefined ? row[disenoIdx] : '').trim().toUpperCase() : '';
                            let medida = null;
                            if (secc && llanta) medida = perfil ? `${secc}/${perfil}R${llanta}` : `${secc}R${llanta}`;
                            priceListMap.set(sku, { sku, marca, medida, modelo, precioBase, fuente: file.name });
                            nuevas++;
                        }
                        if (nuevas > 0) { totalNuevas += nuevas; hojasOk++; }
                    });
                } catch(err) {
                    console.error('Lista de precios ' + file.name, err);
                    errores++;
                } finally {
                    done++;
                    if (done === files.length) finalizePriceList(totalNuevas, hojasOk, errores);
                }
            };
            reader.onerror = function() { done++; errores++; if (done === files.length) finalizePriceList(totalNuevas, hojasOk, errores); };
            reader.readAsArrayBuffer(file);
        });
    }

    function finalizePriceList(nuevas, hojasOk, errores) {
        const msg = `✓ ${priceListMap.size} SKUs en ${hojasOk} hoja/s de marca` + (errores ? ` (${errores} archivo/s con error)` : '');
        statusPriceList.textContent = msg;
        statusPriceList.classList.add('uploaded');
        dropPriceList.classList.add('drag-over');
        tryRenderPedidos();
    }

    // --- PARSE OPORTUNIDADES (una o varias listas del proveedor, formato Guerrini GRUPOA/GRUPOB) ---
    // El precio de la columna OPORTUNIDADES es el precio de lista del ítem en oferta; el descuento
    // configurado ("Descuento Oportunidades") se aplica en calcAndRender, no acá.
    function handleOportunidadesFiles(fileList) {
        const files = Array.from(fileList);
        statusOportun.textContent = 'Procesando...';
        let done = 0, totalNuevas = 0, errores = 0;

        files.forEach(file => {
            const reader = new FileReader();
            reader.onload = function(e) {
                try {
                    const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                    const ws = wb.Sheets[wb.SheetNames[0]];
                    const rows = XLSX.utils.sheet_to_json(ws, { header: 1 });

                    let hIdx = -1, artIdx = 0, diamIdx = -1, seccIdx = -1, llanIdx = -1, disenoIdx = -1, precioIdx = -1;
                    for (let i = 0; i < Math.min(rows.length, 20); i++) {
                        const row = rows[i];
                        if (!row || !Array.isArray(row)) continue;
                        const cols = Array.from(row).map(norm);
                        const tArt = cols.findIndex(c => c.includes('articulo'));
                        const tPre = cols.findIndex(c => c.includes('oportunidad'));
                        if (tArt !== -1 && tPre !== -1) {
                            hIdx = i; artIdx = tArt; precioIdx = tPre;
                            diamIdx   = cols.findIndex(c => c.startsWith('diam'));
                            seccIdx   = cols.findIndex(c => c.startsWith('secc'));
                            llanIdx   = cols.findIndex(c => c.startsWith('llan'));
                            disenoIdx = cols.findIndex(c => c.startsWith('diseno'));
                            break;
                        }
                    }
                    if (hIdx === -1) throw new Error('no se encontró el encabezado (Articulo / OPORTUNIDADES)');

                    let nuevas = 0;
                    for (let i = hIdx + 1; i < rows.length; i++) {
                        const row = rows[i];
                        if (!row || row.length === 0) continue;
                        const sku = cleanSkuProveedor(row[artIdx]);
                        if (!sku || !/\d/.test(sku)) continue;
                        const precioBase = parseFloat(row[precioIdx]) || 0;
                        if (precioBase <= 0) continue;
                        const diam = String(row[diamIdx] !== undefined ? row[diamIdx] : '').trim().split('.')[0];
                        const secc = String(row[seccIdx] !== undefined ? row[seccIdx] : '').trim().split('.')[0];
                        const llan = String(row[llanIdx] !== undefined ? row[llanIdx] : '').trim().split('.')[0];
                        const modelo = String(row[disenoIdx] !== undefined ? row[disenoIdx] : '').trim().toUpperCase();
                        const medida = (diam && secc && llan) ? `${diam}/${secc}R${llan}` : null;
                        offersBySku.set(sku, { precioBase, medida, modelo, fuente: file.name });
                        nuevas++;
                    }
                    totalNuevas += nuevas;
                } catch(err) {
                    console.error('Oportunidad ' + file.name, err);
                    errores++;
                } finally {
                    done++;
                    if (done === files.length) finalizeOportunidades(totalNuevas, errores);
                }
            };
            reader.onerror = function() { done++; errores++; if (done === files.length) finalizeOportunidades(totalNuevas, errores); };
            reader.readAsArrayBuffer(file);
        });
    }

    function finalizeOportunidades(nuevas, errores) {
        const msg = `✓ ${offersBySku.size} oportunidades cargadas` + (errores ? ` (${errores} archivo/s con error)` : '');
        statusOportun.textContent = msg;
        statusOportun.classList.add('uploaded');
        dropOportun.classList.add('drag-over');
        tryRenderPedidos();
    }

    // --- CALCULAR Y RENDERIZAR ---
    // Universo de filas = todos los SKUs de la lista de precios, más los SKUs de ventas/stock
    // que sean neumáticos aunque no estén en ninguna lista de precios cargada.
    function tryRenderPedidos() {
        if (priceListMap.size === 0 && !salesMap && !salesMLMap && !stockMap) return;
        calcAndRender();
    }

    // Ventas final por SKU = la mayor cantidad entre el reporte de ventas y el export de ML,
    // por si alguno de los dos no capturó todas las ventas de ese código.
    function ventasCombinadas(sku) {
        const a = salesMap   ? salesMap.get(sku)   : null;
        const b = salesMLMap ? salesMLMap.get(sku) : null;
        if (!a && !b) return null;
        const unidadesA = a ? a.unidades : 0;
        const unidadesB = b ? b.unidades : 0;
        const ganador = unidadesB > unidadesA ? b : a;
        return { unidades: Math.max(unidadesA, unidadesB), descripcion: (ganador && ganador.descripcion) || (a && a.descripcion) || (b && b.descripcion) || '' };
    }

    function calcAndRender() {
        const M = parseFloat(mesesInput.value) || 2;
        const monthsSales = salesPeriodMonths || 2;
        const descLista = descuentoCombinado(descListaInputs);
        const descOport = descuentoCombinado(descOportInputs);

        const allSkus = new Set(priceListMap.keys());
        if (salesMap) salesMap.forEach((_, sku) => allSkus.add(sku));
        if (salesMLMap) salesMLMap.forEach((_, sku) => allSkus.add(sku));
        if (stockMap) stockMap.forEach((v, sku) => { if (esNeumatico(v.descripcion)) allSkus.add(sku); });

        // Guerrini a veces lista la misma cubierta (misma medida+marca+modelo) bajo dos códigos de
        // artículo distintos. Se agrupan por esa identidad para no duplicar la fila; dentro del grupo
        // se suman las cantidades (ventas/stock pueden estar repartidas entre los dos códigos viejos)
        // y se elige un solo precio representante.
        const groups = new Map();   // key -> array de candidatos
        allSkus.forEach(sku => {
            const priceRec = priceListMap.get(sku) || null;
            const oport    = offersBySku.get(sku)  || null;
            const stock    = stockMap ? stockMap.get(sku) : null;
            // Ventas = la mayor cantidad entre el reporte de ventas y el export de ML para ese SKU.
            const sale     = ventasCombinadas(sku);

            let desc = (stock && stock.descripcion) || (sale && sale.descripcion) || '';
            let medida = priceRec && priceRec.medida;
            let modelo = priceRec && priceRec.modelo;
            if (!medida || !modelo) {
                const mm = medidaModelo(desc);
                medida = medida || mm.medida;
                modelo = modelo || mm.modelo;
            }
            const marca = (priceRec && priceRec.marca) || '';
            // Sin descripción propia (típico de SKUs que solo están en la lista de precios, sin ventas/stock):
            // se arma con medida + modelo + marca en vez de dejarla vacía.
            if (!desc) desc = [medida, modelo, marca].filter(Boolean).join(' ') || '—';

            const precioLista       = (priceRec && priceRec.precioBase > 0) ? priceRec.precioBase * descLista : 0;
            const precioOportunidad = (oport && oport.precioBase > 0) ? oport.precioBase * descOport : 0;
            const enOferta = precioOportunidad > 0;
            const costoStock = stock ? stock.costo : 0;

            const sucursales = stock ? (stock.cgil + stock.sMarzo + stock.sMarzo1435) : 0;
            const full       = stock ? stock.full : 0;
            const enCamino   = stock ? (stock.enCamino || 0) : 0;
            const totalStock = sucursales + full;
            const totalSold  = sale ? sale.unidades : 0;

            // Ruido: SKU que no está en ninguna lista de precios (no se puede pedir), no tuvo ventas
            // y no tiene stock en ningún lado -> no aporta nada, no vale la pena mostrarlo.
            if (!priceRec && !sale && totalStock === 0) return;

            // La identidad del grupo se toma de la lista de precios (medida+marca+modelo tal cual la
            // cargó Guerrini), no de la medida/modelo detectados por fallback, para no agrupar por error.
            const groupKey = (priceRec && priceRec.marca && priceRec.medida && priceRec.modelo)
                ? `${priceRec.medida}|${priceRec.marca}|${priceRec.modelo}`.toUpperCase()
                : `sku:${sku}`;

            const candidate = {
                sku, desc, marca, medida, modelo,
                totalSold, sucursales, full, enCamino, totalStock,
                hasStock: !!stock, hasSales: !!sale,
                precioLista, precioOportunidad, enOferta, costoStock,
                ofertaFuente: oport ? etiquetaFuente(oport.fuente) : ''
            };
            if (!groups.has(groupKey)) groups.set(groupKey, []);
            groups.get(groupKey).push(candidate);
        });

        pedidosResults = [];
        groups.forEach(list => {
            const totalSold   = list.reduce((s, r) => s + r.totalSold, 0);
            const sucursales  = list.reduce((s, r) => s + r.sucursales, 0);
            const full        = list.reduce((s, r) => s + r.full, 0);
            const enCamino    = list.reduce((s, r) => s + (r.enCamino || 0), 0);
            const totalStock  = sucursales + full;
            const hasStock    = list.some(r => r.hasStock);
            const hasSales    = list.some(r => r.hasSales);

            // Precio representante del grupo: la oportunidad más barata si hay alguna; si no,
            // el precio de lista más barato; si ninguno tiene precio, queda sin precio (fallback a costo de stock).
            const conOferta = list.filter(r => r.enOferta);
            const conLista  = list.filter(r => r.precioLista > 0);
            let winner;
            if (conOferta.length) winner = conOferta.reduce((a, b) => a.precioOportunidad <= b.precioOportunidad ? a : b);
            else if (conLista.length) winner = conLista.reduce((a, b) => a.precioLista <= b.precioLista ? a : b);
            else winner = list[0];

            const costoStockFallback = Math.max(0, ...list.map(r => r.costoStock));
            const enOferta = !!winner.enOferta;
            const precioLista = winner.precioLista;
            const precioOportunidad = winner.precioOportunidad;
            // Prioridad de precio: oportunidad (reemplaza) > lista de precios > costo del reporte de stock (fallback).
            const costo = enOferta ? precioOportunidad : (precioLista > 0 ? precioLista : costoStockFallback);
            const fuentePrecio = enOferta ? 'Oportunidad' : (precioLista > 0 ? 'Lista de Precios' : (costoStockFallback > 0 ? 'Costo de stock' : ''));
            const skusAlt = list.filter(r => r !== winner).map(r => r.sku);

            const monthly     = totalSold / monthsSales;
            // Se descuenta lo que ya está "en camino" (por recibir): no hace falta volver a pedirlo.
            const needed      = hasStock ? Math.max(0, Math.ceil(monthly * M - totalStock - enCamino)) : 0;
            // Solo se recomienda comprar marcas que vende Guerrini (el proveedor de este pedido).
            const esGuerrini  = esMarcaGuerrini(winner.marca, winner.desc);
            const recommended = (hasStock && esGuerrini) ? redondearPedido(needed) : 0;
            const investment  = recommended * costo;

            pedidosResults.push({
                sku: winner.sku, skusAlt, desc: winner.desc, marca: winner.marca, medida: winner.medida, modelo: winner.modelo,
                dibujo: dibujoDeDesc(winner.desc),
                totalSold, sucursales, full, enCamino, totalStock, hasStock, hasSales,
                needed, recommended, costo, costoStock: costoStockFallback, precioLista, precioOportunidad, investment,
                enOferta, ofertaFuente: winner.ofertaFuente, fuentePrecio
            });
        });

        // Orden principal: por medida (ancho/perfil/llanta numérico); dentro de la misma medida, por marca y modelo.
        pedidosResults.sort((a, b) =>
            compararMedida(a.medida, b.medida) ||
            a.marca.localeCompare(b.marca) ||
            String(a.modelo || '').localeCompare(String(b.modelo || '')) ||
            a.sku.localeCompare(b.sku)
        );

        // Stats
        const toOrder     = pedidosResults.filter(r => r.recommended > 0);
        const totalUnits  = toOrder.reduce((s, r) => s + r.recommended, 0);
        const totalInv    = toOrder.reduce((s, r) => s + r.investment, 0);
        const totalVentas = pedidosResults.reduce((s, r) => s + r.totalSold, 0);
        const enOfertaCount = pedidosResults.filter(r => r.enOferta).length;

        document.getElementById('pedidos-stat-skus').textContent      = pedidosResults.length;
        document.getElementById('pedidos-stat-ventas').textContent    = fmt(totalVentas);
        document.getElementById('pedidos-stat-unidades').textContent  = fmt(totalUnits);
        document.getElementById('pedidos-stat-inversion').textContent = '$' + fmt(totalInv);
        const statOferta = document.getElementById('pedidos-stat-oferta');
        if (statOferta) statOferta.textContent = fmt(enOfertaCount);
        const statPeriodo = document.getElementById('pedidos-stat-periodo');
        if (statPeriodo) statPeriodo.textContent = salesMap ? `${monthsSales.toFixed(1)} m` : '—';

        // Tabla
        resultsBody.innerHTML = '';
        pedidosResults.forEach(item => {
            const tr = document.createElement('tr');
            if (item.enOferta) tr.style.borderLeft = '3px solid var(--tinta)';
            else if (item.recommended > 0) tr.style.borderLeft = '3px solid var(--bien)';

            let ofertaCell;
            if (item.enOferta) {
                const ahorro = item.precioLista > 0 ? Math.round((item.precioOportunidad / item.precioLista - 1) * 100) : null;
                const tip = (ahorro !== null ? `Precio de oportunidad vs. lista: ${ahorro >= 0 ? '+' : ''}${ahorro}% — ` : 'Precio de oportunidad — ') + (item.ofertaFuente || 'proveedor') + '. Reemplaza al precio de lista.';
                ofertaCell = `<span title="${tip}" style="display:inline-block; padding:2px 8px; border-radius:10px; background:var(--zona); color:var(--tinta); font-weight:600; font-size:0.8rem;"><i class="fa-solid fa-tags"></i> En oferta</span>`;
            } else {
                ofertaCell = '<span style="color:var(--text-secondary);">—</span>';
            }

            const skuTip = item.skusAlt && item.skusAlt.length ? `También listado con el/los código/s: ${item.skusAlt.join(', ')} (se unificó por ser la misma medida/marca/modelo).` : '';

            tr.innerHTML = `
                <td><strong title="${skuTip}">${item.sku}${item.skusAlt && item.skusAlt.length ? ' <i class="fa-solid fa-circle-info" style="font-size:0.7rem; opacity:0.6;"></i>' : ''}</strong></td>
                <td style="text-align:center;">${item.medida || '—'}</td>
                <td>${item.marca || '—'}</td>
                <td>${item.modelo || '—'}</td>
                <td style="text-align:center;">${item.dibujo === 'Taco'
                    ? '<span style="display:inline-block; padding:2px 8px; border-radius:10px; background:var(--ojof); color:var(--ojo); font-weight:600; font-size:0.78rem;">Taco</span>'
                    : (item.dibujo === 'Lisa' ? '<span style="color:var(--text-secondary); font-size:0.8rem;">Lisa</span>' : '—')}</td>
                <td style="font-size:0.82rem; color:var(--text-secondary);">${item.desc}</td>
                <td style="text-align:center;">${item.hasSales ? item.totalSold : '—'}</td>
                <td style="text-align:center;">${item.hasStock ? item.sucursales : '—'}</td>
                <td style="text-align:center;">${item.hasStock ? item.full : '—'}</td>
                <td style="text-align:center;" title="Mercadería en camino (ya por recibirse). Se descuenta del pedido.">${item.hasStock && item.enCamino > 0 ? `<span style="color:var(--tinta); font-weight:600;">${item.enCamino}</span>` : (item.hasStock ? '0' : '—')}</td>
                <td style="text-align:center;" title="${item.recommended > 0 ? `Necesidad calculada: ${item.needed} — redondeado a ${item.recommended}` : ''}"><strong style="color:${item.recommended > 0 ? 'var(--bien)' : 'inherit'};">${item.recommended || '—'}</strong></td>
                <td style="text-align:center;">${ofertaCell}</td>
                <td style="text-align:center;">${item.costo > 0 ? '$' + fmt(item.costo) : '—'}</td>
                <td style="text-align:center; font-size:0.78rem; color:var(--text-secondary);">${item.fuentePrecio || '—'}</td>
                <td style="text-align:center;">${item.investment > 0 ? '$' + fmt(item.investment) : '—'}</td>
            `;
            resultsBody.appendChild(tr);
        });

        resultsPanel.style.display = '';
    }

    // Recalcular al cambiar meses
    mesesInput.addEventListener('change', tryRenderPedidos);
    mesesInput.addEventListener('input',  tryRenderPedidos);

    // --- EXPORTAR EXCEL ---
    btnDownload.addEventListener('click', () => {
        if (pedidosResults.length === 0) {
            Swal.fire('Sin datos', 'Cargá al menos la lista de precios para generar el Excel.', 'info');
            return;
        }
        const M = parseFloat(mesesInput.value) || 2;
        const data = pedidosResults.map(item => ({
            'SKU': item.sku,
            'Medida': item.medida || '',
            'Marca': item.marca || '',
            'Modelo': item.modelo || '',
            'Dibujo': item.dibujo || '',
            'Descripción': item.desc,
            'Ventas': item.hasSales ? item.totalSold : '',
            'Total Sucursales': item.hasStock ? item.sucursales : '',
            'Stock ML Full': item.hasStock ? item.full : '',
            'En Camino (por recibir)': item.hasStock ? item.enCamino : '',
            'Cantidad a Comprar': item.recommended || '',
            // Precio efectivo para sumar directo: si está en oferta muestra el precio de oportunidad,
            // si no, el de lista. Así una sola columna sirve para el total.
            'Precio Lista (con descuento)': (item.enOferta ? item.precioOportunidad : item.precioLista) || '',
            'En Oferta': item.enOferta ? `Sí (${item.ofertaFuente})` : '',
            'Costo Usado (ARS)': item.costo || '',
            'Precio Usado': item.fuentePrecio || '',
            'Otros Códigos (misma medida/marca/modelo)': (item.skusAlt && item.skusAlt.length) ? item.skusAlt.join(', ') : '',
            'Inversión (ARS)': item.investment || ''
        }));
        // xlsx-js-style (si cargó) permite colorear filas; si no está disponible se exporta sin color.
        const XLib = (typeof XLSXStyle !== 'undefined' && XLSXStyle) ? XLSXStyle : XLSX;
        const ws = XLib.utils.json_to_sheet(data);
        ws['!cols'] = [
            {wch:12},{wch:16},{wch:14},{wch:14},{wch:8},{wch:45},{wch:10},{wch:16},{wch:12},{wch:18},{wch:16},{wch:20},{wch:18},{wch:16},{wch:16},{wch:32},{wch:16}
        ];

        // Bandas de color por grupo de medida: todas las filas de la misma medida comparten color,
        // alternando entre 2 tonos para que se note dónde empieza el grupo siguiente.
        if (XLib === XLSXStyle) {
            const FILL_COLORS = ['FFFFFF', 'DDEBF7'];
            const numCols = Object.keys(data[0] || {}).length;
            let lastMedida = null, colorIdx = -1;
            pedidosResults.forEach((item, i) => {
                const medidaKey = item.medida || ' sin-medida';
                if (medidaKey !== lastMedida) { colorIdx = (colorIdx + 1) % FILL_COLORS.length; lastMedida = medidaKey; }
                for (let c = 0; c < numCols; c++) {
                    const addr = XLib.utils.encode_cell({ r: i + 1, c });
                    if (ws[addr]) ws[addr].s = { fill: { fgColor: { rgb: FILL_COLORS[colorIdx] } } };
                }
            });
        }

        const wbOut = XLib.utils.book_new();
        XLib.utils.book_append_sheet(wbOut, ws, 'Lista de Precios');
        const dateStr = new Date().toISOString().split('T')[0];
        XLib.writeFile(wbOut, `Lista_de_Precios_Neumaticos_${M}m_${dateStr}.xlsx`);
    });
})();

// =============================================
// --- MÓDULO COMPETENCIA ML ---
// =============================================
// Por cada SKU nuestro guarda los links/MLA de los competidores con su precio
// (en localStorage, con export/import a Excel) y lo compara contra nuestra
// publicación más barata: ¿podemos bajar para ganarle sin perder el margen mínimo?
(function () {
    const STORE_KEY = CUENTA.clave('competenciaML.v1');
    const IVA = 1.21;

    const $ = (id) => document.getElementById(id);
    const dropPub = $('drop-zone-comp-pub');
    const dropStock = $('drop-zone-comp-stock');
    if (!dropPub) return;
    const filePub = $('file-comp-pub');
    const fileStock = $('file-comp-stock');
    const statusPub = $('status-comp-pub');
    const statusStock = $('status-comp-stock');
    const btnProcess = $('btn-process-comp');
    const resultsPanel = $('results-panel-comp');
    const tbody = $('results-body-comp');
    const inBuscar = $('comp-buscar');
    const selVista = $('comp-vista');
    const selOrden = $('comp-orden');
    const chkSoloStock = $('comp-solo-stock');
    const selTipo = $('comp-tipo');   // todos, cubiertas o Etman
    const delTipo = () => selTipo.value ? items.filter(it => (it.tipo || 'cubierta') === selTipo.value) : items;

    let pubs = null;    // [{sku, baseSku, kitN, mla, title, precio, precioLista, stock, full}] de la cuenta elegida
    let costos = null;  // { SKU: {costo, desc} }
    // Dos cuentas de ML. La principal exporta las publicaciones con SKU; la secundaria no,
    // así que sus publicaciones se emparejan con el stock por medida, marca y modelo.
    const CUENTAS = {
        principal: { nombre: 'Principal', detalle: 'NEUMÁTICOS NUEVOS', tipo: 'pub' },
        secundaria: { nombre: 'Secundaria', detalle: 'JUAN CARLOS MARGARIA', tipo: 'pub2' }
    };
    const CUENTA_KEY = CUENTA.clave('competenciaML.cuenta.v1');
    let cuenta = (() => { try { return CUENTAS[localStorage.getItem(CUENTA_KEY)] ? localStorage.getItem(CUENTA_KEY) : 'principal'; } catch (e) { return 'principal'; } })();
    const pubsCuenta = { principal: null, secundaria: null };   // tal como se leyeron del Excel
    let sinEmparejar = [];   // publicaciones de la cuenta secundaria que no se pudieron asociar a un SKU
    // Reglas fijas: ganarle al rival por $1.000 y que el neto (lo que recibimos) quede por encima del costo c/IVA.
    const DIFERENCIA_RIVAL = 1000;
    // Comisión y envío de referencia (costos_ml.js, sacado del reporte Ventas AR)
    // Impuestos que ML estima y descuenta en "Recibís" (retenciones según info fiscal). Se aplican
    // junto con la comisión real de ML; la comisión aproximada del reporte de ventas ya los incluye en parte.
    const IMPUESTOS_ML = 0.031;
    // Costos reales de nuestras publicaciones consultados a ML (comisión y envío), por MLA
    const COSTOS_KEY = 'competenciaML.costosml.v1';
    let costosML = (() => { try { return JSON.parse(localStorage.getItem(COSTOS_KEY)) || {}; } catch (e) { return {}; } })();
    const CML = window.COSTOS_ML || { comisionDefault: 0.156, envioDefault: 18495, comisionPorMla: {}, envioPorSku: {}, envioPorMedida: {}, envioPorRodado: {} };
    let items = [];     // un elemento por SKU (base de la tabla)

    // ---------- helpers ----------
    const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const fmt$ = (n) => (n == null || isNaN(n)) ? '—' : (n < -0.5 ? '-$' : '$') + Math.abs(Math.round(n)).toLocaleString('es-AR');
    const fmtPct = (n) => (n == null || isNaN(n)) ? '—' : (n * 100).toFixed(1).replace('.', ',') + '%';
    const toNum = (v) => {
        if (v === null || v === undefined || v === '' || v === '-') return null;
        if (typeof v === 'number') return v;
        let s = String(v).replace(/[^0-9,.-]/g, '');
        if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');   // 98.000,50
        else s = s.replace(/[.,](?=\d{3}(\D|$))/g, '');                        // 98.000 / 98,000
        const n = parseFloat(s);
        return isNaN(n) ? null : n;
    };
    const normSku = (s) => String(s == null ? '' : s).replace(/^['"]+|['"]+$/g, '').trim().toUpperCase();
    const hoy = () => new Date().toISOString().slice(0, 10);
    const fmtFecha = (iso) => iso ? iso.slice(8, 10) + '/' + iso.slice(5, 7) : '';

    // Link o MLA → { mla, url }
    function parseRef(input) {
        const raw = String(input || '').trim();
        if (!raw) return null;
        const m = raw.match(/MLA[-_ ]?(\d{6,})/i) || raw.match(/^(\d{8,})$/);
        const mla = m ? 'MLA' + m[1] : '';
        let url = /^https?:\/\//i.test(raw) ? raw.split('#')[0] : '';
        if (!url && mla) url = 'https://articulo.mercadolibre.com.ar/MLA-' + mla.slice(3);
        if (!mla && !url) return null;
        return { mla, url };
    }

    // ---------- almacenamiento de competidores ----------
    function loadStore() {
        try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; }
    }
    let store = loadStore();
    function saveStore() {
        try { localStorage.setItem(STORE_KEY, JSON.stringify(store)); }
        catch (e) { Swal.fire('Atención', 'No se pudieron guardar los competidores en este navegador. Exportalos a Excel para no perderlos.', 'warning'); }
    }
    const compsOf = (sku) => store[sku] || [];

    // Datos de la revisión de la mañana: nuestros precios, costos y competencia por SKU (api/_lib/competencia.js).
    // La cuenta principal los usa directo, sin subir ningún Excel; la secundaria toma de acá solo los competidores.
    let cargandoApp = true, filtroOtra = null;
    let deApp = null, rivalesApp = new Map();
    const automatico = () => cuenta === 'principal' && !!deApp;
    const DIAS_MANUAL = 7;   // con precios de hoy a mano, uno cargado hace más que esto ya no decide
    // Cargados a mano + los que trae Mercado Libre. Los de nuestra otra cuenta (por su Excel) no son rivales.
    function todosComps(it) {
        const r = rivalesApp.get(it.sku);
        if (!r || !r.rivales.length) return compsOf(it.sku);
        const crudas = pubsCuenta.secundaria || [];
        if (!filtroOtra || filtroOtra.de !== crudas) filtroOtra = { de: crudas, es: filtroOtraCuenta(crudas) };   // publicidad.js
        const nuestra = filtroOtra.es(it.title);
        const fecha = deApp.competencia, dia = fecha && new Date(fecha).toLocaleDateString('sv-SE');
        const ml = r.rivales.filter(x => !nuestra(x[0], x[4])).map(([precio, titulo, vendidas, catalogo, mla], i) => ({
            id: 'ml' + i, deMl: true, precio, titulo, vendidas, gana: !!mla, mla: mla || '', fecha: dia,
            vendedor: mla ? 'Gana el catálogo' : vendidas ? `Vendió ${vendidas}` : 'Sin ventas',
            // Con la publicación: sin eso ML muestra al vendedor que más le conviene a quien mira (cerca nuestro, nosotros)
            url: catalogo ? 'https://www.mercadolibre.com.ar/p/' + catalogo + (mla ? '?pdp_filters=item_id:' + mla : '') : urlBusquedaMl({ title: titulo })
        }));
        if (!ml.length) return compsOf(it.sku);
        const vistos = new Set(ml.filter(c => c.mla).map(c => c.mla));
        return [...ml, ...compsOf(it.sku).filter(c => !vistos.has(c.mla)).map(c => (diasDesde(c.fecha) ?? 99) > DIAS_MANUAL ? { ...c, viejo: true } : c)];
    }

    // Producto de catálogo de ML de cada SKU (se guarda apenas la API lo informa, aunque el 403 impida
    // traer los vendedores): sirve para abrir directo la página del producto y cargar los competidores a mano.
    const CATALOGOS_KEY = CUENTA.clave('competenciaML.catalogos.v1');
    let catalogos = (() => { try { return JSON.parse(localStorage.getItem(CATALOGOS_KEY)) || {}; } catch (e) { return {}; } })();
    function guardarCatalogos() { try { localStorage.setItem(CATALOGOS_KEY, JSON.stringify(catalogos)); } catch (e) { /* sin almacenamiento */ } }
    function upsertComp(sku, comp) {
        const list = store[sku] || (store[sku] = []);
        const same = list.find(c => (comp.mla && c.mla === comp.mla) || (!comp.mla && c.url === comp.url));
        if (same) Object.assign(same, comp, { id: same.id });
        else list.push(Object.assign({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6) }, comp));
    }

    // ---------- parsers ----------
    function findHeader(rows, needles) {
        for (let i = 0; i < Math.min(rows.length, 25); i++) {
            const up = (rows[i] || []).map(c => String(c).trim().toUpperCase());
            if (needles.every(n => up.some(h => h === n || h.includes(n)))) return i;
        }
        return -1;
    }

    // Excel de "Modificar publicaciones" de ML (ITEM_ID, SKU, TITLE, PRICE, SALE_PRICE, STOCK...)
    function parsePublicaciones(rows) {
        const h = findHeader(rows, ['ITEM_ID', 'SKU', 'PRICE']);
        if (h === -1) throw new Error('No encontré las columnas ITEM_ID, SKU y PRICE. Bajá el Excel de Modificar publicaciones incluyendo los precios.');
        const up = rows[h].map(c => String(c).trim().toUpperCase());
        const c = (name) => up.indexOf(name);
        const cMla = c('ITEM_ID'), cSku = c('SKU'), cTitle = c('TITLE'), cPrice = c('PRICE'),
            cSale = c('SALE_PRICE'), cTotal = c('TOTAL_STOCK_ALL_STORES'), cFlex = c('STOCK_FLEX'), cFull = c('STOCK_FULL');
        const out = [];
        for (let i = h + 1; i < rows.length; i++) {
            const r = rows[i];
            if (!r) continue;
            const mla = String(r[cMla] || '').trim();
            if (!/^MLA\d+/i.test(mla)) continue;
            const sku = normSku(r[cSku]);
            if (!sku) continue;
            const lista = toNum(r[cPrice]);
            const promo = cSale !== -1 ? toNum(r[cSale]) : null;
            const precio = (promo != null && promo > 0) ? promo : lista;
            if (precio == null || precio <= 0) continue;
            const kit = sku.match(/^KITX(\d+)-(.+)$/);
            const stockCol = cTotal !== -1 ? cTotal : cFlex;
            out.push({
                sku, mla,
                baseSku: kit ? kit[2] : sku,
                kitN: kit ? parseInt(kit[1], 10) : 1,
                title: cTitle !== -1 ? String(r[cTitle] || '').trim() : '',
                precio, precioLista: lista, enPromo: promo != null && promo > 0 && promo < lista,
                stock: stockCol !== -1 ? (toNum(r[stockCol]) || 0) : 0,
                full: cFull !== -1 ? (toNum(r[cFull]) || 0) : 0
            });
        }
        if (!out.length) throw new Error('El archivo no tiene publicaciones con SKU y precio.');
        return out;
    }

    // Excel de "Modificar publicaciones" SIN columna SKU (cuenta secundaria). El SKU se
    // resuelve después contra el stock del sistema (ver emparejar).
    function parsePublicacionesSinSku(rows) {
        const h = findHeader(rows, ['ITEM_ID', 'TITLE', 'PRICE']);
        if (h === -1) throw new Error('No encontré las columnas ITEM_ID, TITLE y PRICE. Bajá el Excel de Modificar publicaciones incluyendo los precios.');
        const up = rows[h].map(c => String(c).trim().toUpperCase());
        const c = (name) => up.indexOf(name);
        const cMla = c('ITEM_ID'), cTitle = c('TITLE'), cPrice = c('PRICE'), cSale = c('SALE_PRICE'), cFull = c('STOCK_FULL');
        let cStock = up.findIndex(x => x.startsWith('STORE_STOCK_QUANTITY'));
        if (cStock === -1) cStock = up.findIndex(x => x === 'TOTAL_STOCK_ALL_STORES' || x === 'STOCK_FLEX');
        const out = [];
        for (let i = h + 1; i < rows.length; i++) {
            const r = rows[i];
            if (!r) continue;
            const mla = String(r[cMla] || '').trim();
            if (!/^MLA\d+/i.test(mla)) continue;
            const lista = toNum(r[cPrice]);
            const promo = cSale !== -1 ? toNum(r[cSale]) : null;
            const precio = (promo != null && promo > 0) ? promo : lista;
            if (precio == null || precio <= 0) continue;
            const title = String(r[cTitle] || '').trim();
            const kit = sinAcentos(title).match(/\bKIT\s*(?:X|DE)?\s*(\d+)\b/);
            out.push({
                sku: null, mla, title,
                kitN: kit ? Math.max(parseInt(kit[1], 10), 1) : 1,
                precio, precioLista: lista, enPromo: promo != null && promo > 0 && promo < lista,
                stock: cStock !== -1 ? (toNum(r[cStock]) || 0) : 0,
                full: cFull !== -1 ? (toNum(r[cFull]) || 0) : 0
            });
        }
        if (!out.length) throw new Error('El archivo no tiene publicaciones con precio.');
        return out;
    }
    // Detecta el formato: con columna SKU es la cuenta principal; sin SKU, la secundaria.
    function parsePublicacionesAuto(rows) {
        // Si ya está elegida la cuenta secundaria, el Excel se carga ahí aunque traiga columna SKU
        if (cuenta === 'secundaria') return { cuenta: 'secundaria', datos: parsePublicacionesSinSku(rows) };
        if (findHeader(rows, ['ITEM_ID', 'SKU', 'PRICE']) !== -1) return { cuenta: 'principal', datos: parsePublicaciones(rows) };
        return { cuenta: 'secundaria', datos: parsePublicacionesSinSku(rows) };
    }

    // ---------- emparejar título de ML ↔ SKU del stock ----------
    const sinAcentos = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
    // Clave de medida: 205/55R16, 205/75R16C, 195R15C, 31X10.50R15
    function claveMedida(txt) {
        const t = sinAcentos(txt);
        let m = t.match(/(?:^|[^\d])P?(\d{3})\s*[\/\s]\s*(\d{2})\s*(?:Z?R|-)?\s*(\d{2})(?!\d)\s*(C\b)?/);
        if (m) return `${m[1]}/${m[2]}R${m[3]}${m[4] ? 'C' : ''}`;
        m = t.match(/(?:^|[^\d])(\d{3})\s*R\s*(\d{2})\s*C\b/);
        if (m) return `${m[1]}R${m[2]}C`;
        m = t.match(/(\d{2})\s*X\s*(\d{1,2}[.,]\d{2})\s*R?\s*(\d{2})/);
        if (m) return `${m[1]}X${m[2].replace(',', '.')}R${m[3]}`;
        return null;
    }
    // Códigos de modelo: KT6000, MH15, DH03, FM601, AT51, DSU02...
    function modelos(txt) {
        const t = sinAcentos(txt).replace(/[^A-Z0-9]+/g, ' ');
        return new Set(t.split(' ').filter(w => /^[A-Z]{1,4}\d{1,4}$/.test(w) && !/^(Z?R\d{2}|P\d{3}|LT\d*|X\d+)$/.test(w)));
    }
    const RUIDO = new Set(['NEUMATICO', 'NEUMATICOS', 'CUBIERTA', 'LLANTA', 'AUTO', 'NUEVO', 'CAMIONETA', 'UTILITARIO', 'SEGURIDAD',
        'INDICE', 'VELOCIDAD', 'SPORT', 'RENDIMIENTO', 'MAXIMO', 'MAYOR', 'DEPORTIVO']);
    const palabras = (txt) => new Set(sinAcentos(txt).replace(/[^A-Z]+/g, ' ').split(' ').filter(w => w.length >= 5 && !RUIDO.has(w)));
    function indiceStock(costosMap) {
        const porMedida = {};
        Object.entries(costosMap).forEach(([sku, c]) => {
            const k = claveMedida(c.desc);
            if (k) (porMedida[k] = porMedida[k] || []).push({ sku, mods: modelos(c.desc), pals: palabras(c.desc) });
        });
        return porMedida;
    }
    // → { sku } o { motivo }. Exige misma medida y que coincida el modelo o la marca.
    function emparejar(titulo, indice, preferidos) {
        const k = claveMedida(titulo);
        if (!k) return { motivo: 'No es un neumático o no tiene la medida en el título' };
        // 205/75R16 y 205/75R16C cuentan como la misma medida (muchos títulos no ponen la C)
        const base = k.replace(/C$/, '');
        const cands = [...(indice[base] || []), ...(indice[base + 'C'] || [])];
        if (!cands.length) return { motivo: `La medida ${k} no está en el stock` };
        const mods = modelos(titulo), pals = palabras(titulo);
        const pts = cands.map(c => {
            const mod = [...c.mods].some(x => mods.has(x));
            const marca = [...c.pals].filter(x => pals.has(x)).length;
            const extra = c.pals.size - marca;   // palabras de la descripción que no están en el título
            return { c, s: (mod ? 2 : 0) + marca - extra * 0.1, mod, marca };
        }).filter(x => x.mod || x.marca).sort((a, b) => b.s - a.s);
        if (!pts.length) return { motivo: `Ningún ${k} del stock coincide en marca o modelo` };
        const empatados = pts.filter(x => Math.abs(x.s - pts[0].s) < 1e-9);
        let elegido = pts[0];
        if (empatados.length > 1) {
            // Mismo producto con dos SKU (p. ej. 33078 y 33078-2021): el que ya está en la cuenta principal, si no el SKU más corto
            elegido = (preferidos && empatados.find(x => preferidos.has(x.c.sku))) ||
                empatados.slice().sort((a, b) => a.c.sku.length - b.c.sku.length || a.c.sku.localeCompare(b.c.sku))[0];
            if (!elegido.mod) return { motivo: `Coincide con varios SKU: ${empatados.map(x => x.c.sku).join(', ')}` };
        } else if (!elegido.mod && mods.size) return { motivo: `El modelo no coincide con ningún ${k} del stock` };
        return { sku: elegido.c.sku };
    }

    // Publicaciones de la cuenta elegida, listas para construir() (la secundaria necesita el stock para tener SKU)
    function actualizarPubs() {
        sinEmparejar = [];
        const crudas = pubsCuenta[cuenta];
        if (!crudas) { pubs = null; return; }
        if (cuenta === 'principal') { pubs = crudas; return; }
        if (!costos) { pubs = null; return; }
        const indice = indiceStock(costos);
        const preferidos = new Set((pubsCuenta.principal || []).map(p => p.baseSku));
        pubs = [];
        crudas.forEach(p => {
            const m = emparejar(p.title, indice, preferidos);
            if (m.sku) { pubs.push({ ...p, sku: m.sku, baseSku: m.sku }); return; }
            sinEmparejar.push({ ...p, motivo: m.motivo });
            // Si es un neumático, igual entra en la tabla (sin costo) para poder buscarle competidores
            const k = claveMedida(p.title);
            if (!k) return;
            const clave = `S/SKU ${k} ${[...modelos(p.title)].sort().join(' ')}`.trim();
            pubs.push({ ...p, sku: clave, baseSku: clave, sinSku: true });
        });
    }

    // stock_todo: SKU → costo y descripción
    function parseStockTodo(rows) {
        const h = findHeader(rows, ['SKU', 'COSTO']);
        if (h === -1) throw new Error("El stock del sistema no tiene columnas 'SKU' y 'Costo'.");
        const up = rows[h].map(c => String(c).trim().toUpperCase());
        const cSku = up.indexOf('SKU');
        let cCosto = up.findIndex(x => x.startsWith('COSTO S/IVA'));
        if (cCosto === -1) cCosto = up.findIndex(x => x.startsWith('COSTO'));
        const cDesc = up.findIndex(x => x.startsWith('DESCRIP'));
        const map = {};
        for (let i = h + 1; i < rows.length; i++) {
            const r = rows[i];
            if (!r) continue;
            const sku = normSku(r[cSku]);
            const costo = toNum(r[cCosto]);
            if (!sku || costo == null || costo <= 0) continue;
            map[sku] = { costo, desc: cDesc !== -1 ? String(r[cDesc] || '').trim() : '' };
        }
        return map;
    }

    // ---------- carga de archivos ----------
    function setupDrop(zone, input, status, type) {
        zone.addEventListener('click', () => input.click());
        zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('drag-over'); });
        zone.addEventListener('dragleave', () => zone.classList.remove('drag-over'));
        zone.addEventListener('drop', (e) => {
            e.preventDefault(); zone.classList.remove('drag-over');
            if (e.dataTransfer.files.length) readFile(e.dataTransfer.files[0], status, type);
        });
        input.addEventListener('change', () => { if (input.files.length) readFile(input.files[0], status, type); input.value = ''; });
    }
    function readFile(file, status, type) {
        status.textContent = file.name;
        status.classList.add('uploaded');
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                const name = type === 'pub' && wb.SheetNames.includes('Publicaciones') ? 'Publicaciones' : wb.SheetNames[0];
                const rows = XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' });
                if (type === 'pub') {
                    // El formato dice de qué cuenta es: con SKU = principal, sin SKU = secundaria
                    const det = parsePublicacionesAuto(rows);
                    pubsCuenta[det.cuenta] = det.datos;
                    guardarDatos(CUENTAS[det.cuenta].tipo, file.name, det.datos);
                    if (det.cuenta !== cuenta) {
                        Swal.fire({ toast: true, position: 'top-end', timer: 5000, showConfirmButton: false, icon: 'info',
                            title: `Es un Excel de la cuenta ${CUENTAS[det.cuenta].nombre.toLowerCase()} (${CUENTAS[det.cuenta].detalle}): lo cargué ahí.` });
                        setCuenta(det.cuenta, { sinRender: true });
                    }
                } else {
                    costos = parseStockTodo(rows);
                    guardarDatos('stock', file.name, costos);
                }
                actualizarPubs();
                pintarCuenta();
                if (type === 'stock') status.textContent = `${file.name} · cargado ahora`;
                btnProcess.disabled = !(pubs && costos);
                if (items.length && pubs) { construir(); render(); }
            } catch (err) {
                console.error(err);
                status.textContent = 'Error al leer';
                status.classList.remove('uploaded');
                if (type === 'stock') costos = null;
                btnProcess.disabled = true;
                Swal.fire('Error', err.message || 'No se pudo leer el archivo.', 'error');
            }
        };
        reader.readAsArrayBuffer(file);
    }
    setupDrop(dropPub, filePub, statusPub, 'pub');
    setupDrop(dropStock, fileStock, statusStock, 'stock');

    // La página recuerda los últimos archivos subidos (ya procesados), así no hay que
    // volver a subirlos cada vez. Se reemplazan al subir uno nuevo.
    const DATA_KEY = CUENTA.clave('competenciaML.datos.v1');
    let datosGuardados = {};   // { pub: {nombre, fecha}, pub2: {...}, stock: {nombre, fecha} }  (pub2 = cuenta secundaria)
    const fmtFechaHora = (iso) => {
        if (!iso) return '';
        const d = new Date(iso);
        return d.toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' }) + ' ' +
            d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' });
    };
    const diasDesde = (iso) => iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : null;
    function guardarDatos(type, nombre, datos) {
        const meta = { nombre, fecha: new Date().toISOString() };
        datosGuardados[type] = meta;
        try {
            const d = JSON.parse(localStorage.getItem(DATA_KEY) || '{}');
            d[type] = { ...meta, datos };
            localStorage.setItem(DATA_KEY, JSON.stringify(d));
        } catch (e) { console.warn('No se pudieron guardar los archivos en el navegador', e); }
    }
    function restaurarDatos() {
        try {
            const d = JSON.parse(localStorage.getItem(DATA_KEY) || '{}');
            ['pub', 'pub2', 'stock'].forEach(type => {
                if (!d[type] || !d[type].datos) return;
                if (type === 'pub') pubsCuenta.principal = d[type].datos;
                else if (type === 'pub2') pubsCuenta.secundaria = d[type].datos;
                else costos = d[type].datos;
                datosGuardados[type] = { nombre: d[type].nombre, fecha: d[type].fecha };
            });
        } catch (e) { console.warn('No se pudieron leer los archivos guardados', e); }
        actualizarPubs();
        pintarCuenta();
    }
    // Estado de la tarjeta de publicaciones y del selector según la cuenta elegida
    function pintarCuenta() {
        document.querySelectorAll('#comp-cuenta [data-cuenta]').forEach(b => b.classList.toggle('active', b.dataset.cuenta === cuenta));
        const meta = (t) => datosGuardados[t];
        const pintar = (status, m) => {
            status.textContent = m ? `${m.nombre} · cargado el ${fmtFechaHora(m.fecha)}` : 'Sin archivo';
            status.classList.toggle('uploaded', !!m);
        };
        pintar(statusPub, meta(CUENTAS[cuenta].tipo));
        pintar(statusStock, meta('stock'));
        const t = $('comp-pub-cuenta');
        if (t) t.textContent = CUENTA.varias() ? CUENTA.nombre() : `${CUENTAS[cuenta].nombre} · ${CUENTAS[cuenta].detalle}`;
        // Con las dos cuentas conectadas, la que vale es la del menú
        $('comp-cuentas').hidden = CUENTA.varias();
        $('comp-cargando').hidden = !cargandoApp;
        $('comp-archivos').hidden = $('comp-comparar').hidden = $('comp-pasos').hidden = cargandoApp || automatico();
        $('comp-pasos-auto').hidden = !cargandoApp && !automatico();
        btnMlBuscar.hidden = automatico();
        const h = $('comp-titulo-cuenta');
        if (h) h.textContent = CUENTA.varias() ? CUENTA.nombre() : `Cuenta ${CUENTAS[cuenta].nombre.toLowerCase()} · ${CUENTAS[cuenta].detalle}`;
        btnProcess.disabled = !(pubs && costos);
    }
    function setCuenta(nueva, opciones = {}) {
        if (!CUENTAS[nueva]) return;
        cuenta = nueva;
        try { localStorage.setItem(CUENTA_KEY, cuenta); } catch (e) { /* sin almacenamiento */ }
        actualizarPubs();
        cargarUltima();
        pintarCuenta();
        if (opciones.sinRender) return;
        expandidos.clear();
        if (automatico() || (pubs && costos)) {
            construir();
            render();
            pintarCambios();
            pintarEstadoMl(estadoMl);
            resultsPanel.classList.remove('hidden');
            if (!automatico() && mlConectado && items.length && tocaActualizar() && (hayExtension() || !bloqueoReciente())) buscarCompetidoresMl({ automatica: true });
        } else {
            items = [];
            resultsPanel.classList.add('hidden');
        }
    }
    document.querySelectorAll('#comp-cuenta [data-cuenta]').forEach(b => b.addEventListener('click', () => {
        const destino = b.dataset.cuenta;
        if (destino === cuenta) return;
        if (mlBuscando) {
            // Se frena la búsqueda en curso (lo ya leído queda guardado) y se cambia de cuenta
            cancelarMl = true;
            if (cancelarExt) cancelarExt();
            const espera = setInterval(() => {
                if (mlBuscando) return;
                clearInterval(espera);
                setCuenta(destino);
            }, 100);
            return;
        }
        setCuenta(destino);
    }));
    // Avisos: archivos viejos y publicaciones de la cuenta secundaria que no se pudieron asociar a un SKU
    function pintarAvisoDatos() {
        const el = $('comp-aviso-datos');
        const d = automatico() && diasDesde(deApp.leido);
        const viejos = automatico() ? [] : [['stock', 'el <b>Stock del Sistema</b> (costos)'], [CUENTAS[cuenta].tipo, 'las <b>Publicaciones</b> (nuestros precios)']]
            .map(([t, txt]) => ({ t, txt, d: diasDesde(datosGuardados[t] && datosGuardados[t].fecha) }))
            .filter(x => x.d != null && x.d >= 2);
        const msgs = [];
        if (d >= 2) msgs.push(`<i class="fa-solid fa-clock-rotate-left"></i><span>La revisión de la mañana no corre desde hace ${d} días: estos precios pueden haber cambiado.</span>`);
        if (automatico() && !deApp.competencia) msgs.push('<i class="fa-solid fa-clock"></i><span>Todavía no se leyó la competencia de esta cuenta. Se lee en la próxima revisión de la mañana; mientras tanto se usan los competidores cargados a mano.</span>');
        if (viejos.length) msgs.push('<i class="fa-solid fa-clock-rotate-left"></i><span>' + viejos.map(x => `${x.txt} es de hace ${x.d} días`).join(' y ') +
            '. Subí el archivo actualizado arriba para que los cálculos estén al día.</span>');
        if (cuenta === 'secundaria' && sinEmparejar.length) msgs.push(`<i class="fa-solid fa-link-slash"></i><span>${sinEmparejar.length} ` +
            `${sinEmparejar.length === 1 ? 'publicación no se pudo asociar' : 'publicaciones no se pudieron asociar'} a un SKU del stock (por medida, marca y modelo): ` +
            `se muestran como <b>Sin SKU</b> y sin costo, pero se les buscan competidores igual. ` +
            (costos && Object.keys(costos).length < 100 ? `<b>Ojo: el stock cargado tiene solo ${Object.keys(costos).length} productos</b>; subí el stock_todo completo. ` : '') +
            `<a href="#" id="comp-ver-sin-sku">Ver cuáles</a></span>`);
        el.hidden = !msgs.length;
        el.innerHTML = msgs.map(m => `<div class="comp-aviso-linea">${m}</div>`).join('');
    }
    $('comp-aviso-datos').addEventListener('click', (e) => {
        if (e.target.id !== 'comp-ver-sin-sku') return;
        e.preventDefault();
        const filas = sinEmparejar.slice().sort((a, b) => a.title.localeCompare(b.title)).map(p =>
            `<tr><td><a href="https://articulo.mercadolibre.com.ar/MLA-${esc(p.mla.replace(/^MLA/i, ''))}" target="_blank" rel="noopener noreferrer">${esc(p.mla)}</a></td>` +
            `<td>${esc(p.title)}</td><td>${fmt$(p.precio)}</td><td>${esc(p.motivo)}</td></tr>`).join('');
        Swal.fire({
            title: 'Publicaciones sin SKU', width: 900,
            html: `<p style="font-size:.9rem;">No entran en la comparación. Si son neumáticos, revisá que la medida y el modelo del título coincidan con la descripción del stock.</p>
                <div style="max-height:420px; overflow:auto; text-align:left;"><table class="comp-sin-sku"><thead><tr><th>MLA</th><th>Título</th><th>Precio</th><th>Motivo</th></tr></thead><tbody>${filas}</tbody></table></div>`
        });
    });
    // ---------- Comisión y envío de referencia ----------
    // Medida "195/55R16" a partir de un título o descripción (acepta 195/55r16, 205 65 R16, 205/45zr17...)
    function medidaDe(txt) {
        const m = String(txt || '').match(/\b(\d{3})\s*[\/\s]\s*(\d{2})\s*(?:Z?R|-)?\s*(\d{2})(?!\d)/i);
        return m ? { medida: `${m[1]}/${m[2]}R${m[3]}`, rodado: 'R' + m[3] } : null;
    }
    const nVentas = (n) => `${n} venta${n === 1 ? '' : 's'}`;
    // Comisión de nuestra publicación y envío por neumático: real si hubo ventas, si no aproximado.
    function costosVenta(sku, mla, texto) {
        const out = { com: CML.comisionDefault, comFuente: 'aproximada (promedio de publicaciones sin cuotas)', comReal: false,
                      envio: CML.envioDefault, envioFuente: 'aproximado (promedio general)', envioReal: false };
        const c = CML.comisionPorMla[mla];
        if (c) Object.assign(out, { com: c[0], comFuente: `real de esta publicación (${nVentas(c[1])})`, comReal: true });
        const md = medidaDe(texto);
        const e = CML.envioPorSku[sku];
        const em = md && CML.envioPorMedida[md.medida];
        const er = md && CML.envioPorRodado[md.rodado];
        if (e) Object.assign(out, { envio: e[0], envioFuente: `real del SKU (${nVentas(e[1])})`, envioReal: true });
        else if (em) Object.assign(out, { envio: em[0], envioFuente: `aproximado por la medida ${md.medida} (${nVentas(em[1])})` });
        else if (er) Object.assign(out, { envio: er[0], envioFuente: `aproximado por el rodado ${md.rodado} (${nVentas(er[1])})` });
        return out;
    }

    // ---------- armado por SKU ----------
    const itemsDeApp = () => deApp.skus.map(s => {
                const cv = costosVenta(s.sku, s.mla, s.desc + ' ' + s.title);
                if (s.com != null) Object.assign(cv, { com: s.com, comReal: true, comFuente: 'la que cobra Mercado Libre en esta publicación, con sus cuotas' });
                if (s.envio != null) Object.assign(cv, { envio: s.envio, envioReal: true, envioFuente: 'el que te cobra Mercado Libre por esta publicación' });
                return { ...cv, ...s, com: cv.com, envio: cv.envio, impuestos: s.com != null ? s.impuestos : 0, cargoFijo: s.fijo, nPubs: s.mlas.length, costoIva: s.costo, costoBase: null };
            });
    function construir() {
        if (automatico()) { items = itemsDeApp(); return; }
        const bySku = new Map();
        pubs.forEach(p => {
            if (!bySku.has(p.baseSku)) bySku.set(p.baseSku, []);
            bySku.get(p.baseSku).push(p);
        });
        items = [...bySku.entries()].map(([sku, ps]) => {
            const simples = ps.filter(p => p.kitN === 1);
            const pool = simples.length ? simples : ps;
            // Nuestra mejor oferta: la publicación con menor precio por unidad
            const mejor = pool.reduce((a, b) => (b.precio / b.kitN < a.precio / a.kitN ? b : a));
            const info = costos[sku];
            const cv = costosVenta(sku, mejor.mla.toUpperCase(), (info && info.desc) + ' ' + mejor.title);
            cv.impuestos = 0;
            const real = costosML[mejor.mla.toUpperCase()];
            if (real && real.comisionPct != null) {
                Object.assign(cv, {
                    com: real.comisionPct, comReal: true, impuestos: IMPUESTOS_ML, cargoFijo: real.cargoFijo || 0,
                    comFuente: `real de ML para esta publicación (${(real.comisionPct * 100).toFixed(1).replace('.', ',')}% + ${(IMPUESTOS_ML * 100).toFixed(1).replace('.', ',')}% impuestos estimados, consultado el ${fmtFecha(real.fecha)})`
                });
            }
            if (real && real.envio != null) {
                Object.assign(cv, {
                    envio: real.envio / mejor.kitN, envioReal: true,
                    envioFuente: `real de ML para esta publicación${real.logistica === 'fulfillment' ? ' (Full)' : ''}${mejor.kitN > 1 ? ', dividido por ' + mejor.kitN + ' neumáticos del kit' : ''} (consultado el ${fmtFecha(real.fecha)})`
                });
            }
            return {
                ...cv,
                sku,
                desc: (info && info.desc) || mejor.title,
                title: mejor.title,
                mla: mejor.mla,
                precio: mejor.precio / mejor.kitN,
                enPromo: mejor.enPromo,
                esKit: mejor.kitN > 1,
                nPubs: ps.length,
                mlas: ps.map(p => p.mla),
                stock: Math.max(...ps.map(p => p.stock)) + Math.max(...ps.map(p => p.full)),
                costoBase: info ? info.costo : null,
                // Las ventas de costos_ml.js son de la cuenta principal
                sinSku: !!mejor.sinSku,
                ventas: cuenta === 'principal' ? ((CML.ventasPorSku || {})[sku] || 0) : null
            };
        });
    }

    // Cálculo con la configuración actual + competidores guardados
    function evaluar(it) {
        const com = Math.min(Math.max(it.com, 0), 0.95);
        const imp = it.impuestos || 0;
        const envio = it.envio + (it.cargoFijo || 0);
        const recib = (p) => p * (1 - com - imp) - envio;
        const dif = DIFERENCIA_RIVAL;
        const costo = it.costoIva != null ? it.costoIva : it.costoBase != null ? it.costoBase * IVA : null;
        const recibimos = recib(it.precio);
        const margen = costo != null ? recibimos - costo : null;
        const margenPct = costo ? margen / costo : null;
        // precio más bajo posible: a ese precio lo que recibimos es igual al costo
        const piso = costo != null ? (costo + envio) / (1 - com - imp) : null;
        const comps = todosComps(it);
        const conPrecio = comps.filter(c => c.precio > 0 && !c.viejo);
        const rival = conPrecio.length ? conPrecio.reduce((a, b) => (b.precio < a.precio ? b : a)) : null;
        const r = { costo, com, imp, envio, recibimos, margen, margenPct, piso, comps, rival, estado: 'sin' };
        if (!rival) { r.estado = comps.length ? 'sinprecio' : 'sin'; return r; }
        if (it.precio <= rival.precio) {
            r.estado = 'ganamos';
            const techo = rival.precio - dif;
            if (techo > it.precio + 1) r.podriaSubir = techo;
            return r;
        }
        r.objetivo = Math.max(rival.precio - dif, 0);
        r.recibObjetivo = recib(r.objetivo);
        r.margenObjetivo = costo != null ? r.recibObjetivo - costo : null;
        r.margenObjetivoPct = costo ? r.margenObjetivo / costo : null;
        if (costo == null) r.estado = 'sincosto';
        else r.estado = r.recibObjetivo > costo ? 'bajar' : 'no';
        return r;
    }

    // ---------- render ----------
    const ORDEN = { bajar: 0, no: 1, sincosto: 2, sinprecio: 3, ganamos: 4, sin: 5 };

    // Cuánto más caros estamos que el competidor más barato (0 si ya somos los más baratos)
    const difPct = ({ it, ev }) => ev.rival && it.precio > ev.rival.precio ? (it.precio - ev.rival.precio) / ev.rival.precio : 0;
    // Impacto: lo que se vende × cuánto nos ganan (sin ventas cuenta como 1 para no quedar en cero)
    const impacto = (f) => ((f.it.ventas || 0) + 1) * (difPct(f) || 0.0001) + f.it.stock / 1e6;
    function comparador(orden) {
        const nz = (v) => (v == null ? Infinity : v);
        switch (orden) {
            case 'dif': return (a, b) => difPct(b) - difPct(a) || (b.it.ventas || 0) - (a.it.ventas || 0);
            case 'ventas': return (a, b) => (b.it.ventas || 0) - (a.it.ventas || 0) || b.it.stock - a.it.stock;
            case 'stock': return (a, b) => b.it.stock - a.it.stock;
            case 'margen': return (a, b) => nz(a.ev.margenPct) - nz(b.ev.margenPct);
            // Sin costo (ganancia desconocida) quedan al final
            case 'margen-desc': return (a, b) => (b.ev.margenPct == null ? -1e9 : b.ev.margenPct) - (a.ev.margenPct == null ? -1e9 : a.ev.margenPct);
            case 'sku': return (a, b) => a.it.sku.localeCompare(b.it.sku, 'es', { numeric: true });
            default: return (a, b) => (ORDEN[a.ev.estado] - ORDEN[b.ev.estado]) || (impacto(b) - impacto(a));
        }
    }

    // Los mismos grupos que Inicio (precios_hoy.js), como SKU
    function gruposDeHoy() {
        const g = preciosParaHoy(delTipo().map(it => datosPrecio(it, evaluar(it)))), sku = (l) => new Set(l.map(f => f.sku));
        return { pierden: sku(g.pierden), suben: sku(g.suben), bajan: sku(g.bajan), dificiles: g.dificiles };
    }
    function pintarGrupos() {
        const g = gruposDeHoy(), total = delTipo().filter(it => !chkSoloStock.checked || it.stock > 0).length;
        $('comp-grupos').innerHTML = [['todos', 'Todas', total], ['hoy-pierden', 'Perdés plata', g.pierden.size], ['hoy-suben', 'Podés subir', g.suben.size], ['hoy-bajan', 'Podés bajar', g.bajan.size], ['dificiles', 'Hay que decidir', g.dificiles]]
            .map(([v, t, n]) => `<button type="button" data-vista="${v}" aria-pressed="${v === selVista.value}"><span>${t}</span><b>${n.toLocaleString('es-AR')}</b></button>`).join('');
    }
    $('comp-grupos').addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        selVista.value = b.dataset.vista; render();
        $('comp-grupos').querySelector('[aria-pressed="true"]').focus();
    });
    // Corregir precio: abre la cuenta debajo de la fila, con el margen que corresponde a lo sugerido
    function corregirFila(boton, it, ev) {
        const tr = boton.closest('tr'), abierta = tr.nextElementSibling;
        if (abierta && abierta.classList.contains('corr-tr')) { abierta.remove(); boton.textContent = 'Corregir precio'; return; }
        const n = document.createElement('tr'); n.className = 'corr-tr';
        n.innerHTML = '<td colspan="6"><div class="ini-raros"><div class="corr-fila"><div></div><div></div></div></div></td>';
        tr.after(n);
        const fila = n.querySelector('.corr-fila');
        if (it.nPubs > 1) fila.children[0].innerHTML = `<small>Cambia solo ${esc(it.mla)}, la más barata de tus ${it.nPubs} publicaciones de este producto.</small>`;
        const aMargen = (p) => (p * (1 - ev.com - ev.imp) - ev.envio) / ev.costo - 1;
        const meta = ev.margen < 0 ? 0 : ev.estado === 'bajar' ? ev.margenObjetivoPct : ev.podriaSubir ? aMargen(ev.podriaSubir) : ev.margenPct;
        abrirCorreccion(fila, { mla: it.mla, precio: it.precio, titulo: it.desc, margen: Math.max(0, Math.floor(meta * 1000) / 10) }, boton);   // corregir_precio.js
    }

    function filasVisibles() {
        const q = inBuscar.value.trim().toLowerCase();
        const vista = selVista.value, paraHoy = gruposDeHoy();
        return delTipo()
            .map(it => ({ it, ev: evaluar(it) }))
            .filter(({ it, ev }) => {
                if (chkSoloStock.checked && !(it.stock > 0)) return false;
                if (q && !(it.sku.toLowerCase().includes(q) || it.desc.toLowerCase().includes(q) ||
                    it.title.toLowerCase().includes(q) || it.mlas.some(m => m.toLowerCase().includes(q)) ||
                    ev.comps.some(c => (c.mla || '').toLowerCase().includes(q) || (c.vendedor || '').toLowerCase().includes(q)))) return false;
                switch (vista) {
                    case 'con': return ev.comps.length > 0;
                    case 'sin': return ev.comps.length === 0;
                    case 'bajar': return ev.estado === 'bajar';
                    case 'no': return ev.estado === 'no';
                    case 'ganamos': return ev.estado === 'ganamos';
                    case 'hoy-pierden': case 'hoy-suben': case 'hoy-bajan': return paraHoy[vista.slice(4)].has(it.sku);
                    case 'dificiles': { const f = datosPrecio(it, ev); return !f.visto && !!casoDificil(f); }
                    case 'pendientes': return !esLista(it.sku);
                    case 'listas': return esLista(it.sku);
                    default: return true;
                }
            })
            .sort(vista === 'dificiles' && selOrden.value === 'prioridad'
                ? (a, b) => (b.it.ventas || 0) - (a.it.ventas || 0) || b.it.stock - a.it.stock
                : comparador(selOrden.value));
    }

    // Qué pide Mercado Libre para ganar la página de catálogo, y si se puede sin perder
    function catalogoHtml(it, ev) {
        const c = it.ganaCatalogo;
        if (!c) return '';
        if (c.gana) return '<div class="comp-sub comp-cat"><i class="fa-solid fa-trophy"></i> Ganás el catálogo' + (ev.estado === 'bajar' ? ': quizás no haga falta bajar' : '') + '</div>';
        const nota = c.minimo == null ? '' : c.para < c.minimo ? ` No conviene: el mínimo es ${fmt$(c.minimo)}` : ' Se puede sin perder';
        return `<div class="comp-sub comp-cat" title="${esc(c.mla)}, hoy a ${fmt$(c.precio)}"><i class="fa-solid fa-trophy"></i> Para ganar el catálogo: ${fmt$(c.para)}.${nota}</div>`;
    }
    function sugerenciaHtml(it, ev) {
        const caso = it.costoIva != null && casoDificil(datosPrecio(it, ev));   // precios_hoy.js
        if (caso) return `<span class="status-badge ${caso.tipo === 'solo' || caso.tipo === 'parejo' ? 'bg-warning' : 'bg-danger'}">${esc(caso.titulo)}</span><div class="comp-sub">${esc(caso.texto)}</div>`;
        switch (ev.estado) {
            case 'bajar':
                return `<span class="status-badge bg-success">Bajar a ${fmt$(ev.objetivo)}</span>
                    <div class="comp-sub">Nos gana por ${fmt$(it.precio - ev.rival.precio)}. A ${fmt$(ev.objetivo)} recibiríamos ${fmt$(ev.recibObjetivo)} neto, ${fmt$(ev.margenObjetivo)} más que el costo (${fmtPct(ev.margenObjetivoPct)})</div>`;
            case 'no':
                return `<span class="status-badge bg-danger">No conviene</span>
                    <div class="comp-sub">Para ganarle habría que ir a ${fmt$(ev.objetivo)}: recibiríamos ${fmt$(ev.recibObjetivo)} neto, ${fmt$(-ev.margenObjetivo)} menos que el costo. Lo mínimo sin perder es ${fmt$(ev.piso)}</div>`;
            case 'ganamos':
                if (ev.margen < 0) return `<span class="status-badge bg-danger">Subir a ${fmt$(Math.ceil(ev.piso))}</span>
                    <div class="comp-sub">Dejás de perder y seguís siendo el más barato: el siguiente está a ${fmt$(ev.rival.precio)}</div>`;
                if (ev.podriaSubir >= it.precio * (1 + PRECIOS_HOY.subaMinima) && !(it.ganaCatalogo && it.ganaCatalogo.gana)) return `<span class="status-badge bg-success">Podés subir a ${fmt$(Math.floor(ev.podriaSubir))}</span>
                    <div class="comp-sub">Seguís siendo el más barato: el siguiente está a ${fmt$(ev.rival.precio)}</div>`;
                return `<span class="status-badge bg-warning">Ya somos más baratos</span>
                    <div class="comp-sub">Por ${fmt$(ev.rival.precio - it.precio)}${ev.podriaSubir ? `. Se podría subir hasta ${fmt$(ev.podriaSubir)} y seguir siendo los más baratos${it.ganaCatalogo && it.ganaCatalogo.gana ? '; ojo, podrías dejar de ganar el catálogo' : ''}` : ''}</div>`;
            case 'sincosto': return `<span class="status-badge bg-info">Sin costo</span><div class="comp-sub">${it.duda ? 'El costo es dudoso: revisalo en Costos' : it.costoIva === null ? 'Falta el costo: cargalo en Costos' : 'El SKU no está en el stock del sistema'}</div>`;
            case 'sinprecio': return `<span class="status-badge bg-info">Falta precio</span><div class="comp-sub">Cargá el precio del competidor</div>`;
            default: return `<span class="comp-muted">Sin competidores</span>`;
        }
    }

    const expandidos = new Set();   // SKU con la lista de competidores desplegada
    const MAX_CHIPS = 3;
    function compsHtml(it, ev) {
        const orden = ev.comps.slice().sort((a, b) => !!a.viejo - !!b.viejo || (a.precio > 0 ? a.precio : Infinity) - (b.precio > 0 ? b.precio : Infinity));
        const abierto = expandidos.has(it.sku);
        const visibles = abierto ? orden : orden.slice(0, MAX_CHIPS);
        const ocultos = orden.length - visibles.length;
        const chips = visibles.map(c => {
            const best = ev.rival && c.id === ev.rival.id;
            // Una sola línea: [🤖] vendedor (link a la publicación) [FULL] · precio · ✕
            const nombre = c.vendedor || c.mla || 'Publicación';
            const info = `${c.vendedor ? c.vendedor + ' · ' : ''}${c.mla || c.url}${c.auto ? ' · encontrado automáticamente' : ''}${c.fecha ? ' · precio del ' + fmtFecha(c.fecha) : ''}`;
            if (c.deMl) return `<div class="comp-chip${best ? ' best' : ''}" title="${esc(c.titulo)} · precio del ${fmtFecha(c.fecha)}">
                <i class="fa-solid ${c.gana ? 'fa-trophy' : 'fa-store'} comp-manual"></i>
                <a class="comp-name" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(c.vendedor)}</a><b class="comp-fijo">${fmt$(c.precio)}</b></div>`;
            return `<div class="comp-chip${best ? ' best' : ''}${c.viejo ? ' viejo' : ''}" title="${esc(info)}${c.viejo ? ' · precio viejo: no se tiene en cuenta' : ''}">
                ${c.auto ? '<i class="fa-solid fa-robot comp-auto"></i>' : '<i class="fa-solid fa-user-pen comp-manual"></i>'}
                <a class="comp-name" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">${esc(nombre)}</a>
                ${c.full ? '<span class="comp-mini" title="Envío Full">FULL</span>' : ''}
                ${c.precioAnterior > 0 && c.precio > 0 && c.precioAnterior !== c.precio
                    ? (c.precio < c.precioAnterior
                        ? `<i class="fa-solid fa-arrow-down comp-baja" title="Bajó: antes ${fmt$(c.precioAnterior)}"></i>`
                        : `<i class="fa-solid fa-arrow-up comp-sube" title="Subió: antes ${fmt$(c.precioAnterior)}"></i>`)
                    : ''}
                <button class="comp-price" data-act="edit" data-sku="${esc(it.sku)}" data-id="${esc(c.id)}" title="Editar precio / datos">${c.precio > 0 ? fmt$(c.precio) : 'sin precio'}</button>
                <button class="comp-del" data-act="del" data-sku="${esc(it.sku)}" data-id="${esc(c.id)}" title="Quitar competidor"><i class="fa-solid fa-xmark"></i></button>
            </div>`;
        }).join('');
        const mas = ocultos > 0
            ? `<button class="comp-more" data-act="more" data-sku="${esc(it.sku)}">+${ocultos} más</button>`
            : (abierto && orden.length > MAX_CHIPS ? `<button class="comp-more" data-act="more" data-sku="${esc(it.sku)}">ver menos</button>` : '');
        return `${chips}${mas}<button class="comp-add" data-act="add" data-sku="${esc(it.sku)}"><i class="fa-solid fa-plus"></i> Competidor</button>` +
            `<button class="comp-add" data-act="buscar" data-sku="${esc(it.sku)}" title="Abre este producto en Mercado Libre para copiar los links de los competidores"><i class="fa-solid fa-magnifying-glass"></i> Buscar</button>`;
    }

    function render() {
        pintarAvisoDatos();
        const filas = filasVisibles();
        tbody.innerHTML = filas.map(({ it, ev }) => {
            const mColor = ev.margen == null ? '' : ev.margen < 0 ? 'text-danger' : 'text-success';
            const pubUrl = 'https://articulo.mercadolibre.com.ar/MLA-' + it.mla.replace(/^MLA/i, '');
            // Verde: podemos bajar y ganarle. Rojo: para ganarle (o ya hoy) el neto queda debajo del costo.
            const color = ev.estado === 'bajar' ? 'comp-verde'
                : (ev.estado === 'no' || (ev.margen != null && ev.margen < 0)) ? 'comp-rojo' : '';
            const lista = listaDe(it.sku);
            return `<tr class="comp-row comp-${ev.estado} ${color}${lista ? ' comp-lista' : ''}">
                <td class="comp-tick"><label title="${lista ? `Marcada como lista el ${esc(fmtFecha(lista.fecha))}${lista.precio ? ' (precio en ese momento: ' + fmt$(lista.precio) + ')' : ''}. Destildá para volver a pendiente` : 'Marcar como lista (ya revisada / ajustada)'}">
                    <input type="checkbox" data-act="lista" data-sku="${esc(it.sku)}"${lista ? ' checked' : ''}></label></td>
                <td class="comp-prod">${it.sinSku
                    ? `<span class="comp-muted" title="No se encontró el SKU en el stock del sistema: sin costo no se puede calcular el margen">Sin SKU</span>`
                    : `<span class="sku-cell"><strong>${esc(it.sku)}</strong>
                    <button type="button" class="copy-sku-btn" data-act="copy" data-sku="${esc(it.sku)}" title="Copiar SKU" aria-label="Copiar SKU"><i class="fa-regular fa-copy"></i></button></span>`}
                    ${productoHtml(it.desc)}
                    <div class="comp-sub">Stock ${it.stock}${it.ventas != null ? ` · <span title="Unidades vendidas en Mercado Libre en los últimos ${CML.dias || 90} días">${it.ventas} ${it.ventas === 1 ? 'vendido' : 'vendidos'}</span>` : ''} · ${it.nPubs} ${it.nPubs === 1 ? 'publicación' : 'publicaciones'}</div></td>
                <td class="comp-num"><strong>${fmt$(it.precio)}</strong>${it.enPromo ? ' <span class="comp-tag">promo</span>' : ''}${it.esKit ? ' <span class="comp-tag">kit c/u</span>' : ''}
                    <div class="comp-sub"><a href="${pubUrl}" target="_blank" rel="noopener noreferrer">${esc(it.mla)}</a></div>
                    <div class="comp-sub" title="Precio más bajo al que lo que recibimos sigue cubriendo el costo">Mínimo ${fmt$(ev.piso)}</div></td>
                <td class="comp-num"><strong class="${mColor}">${fmt$(ev.margen)}</strong> <span class="${mColor}">${fmtPct(ev.margenPct)}</span>
                    <div class="comp-sub">Recibimos ${fmt$(ev.recibimos)}<br>Costo ${fmt$(ev.costo)}</div>
                    <div class="comp-sub" title="Comisión: ${esc(it.comFuente)}&#10;Envío: ${esc(it.envioFuente)}">Com. ${fmtPct(ev.com)}${ev.imp ? ' + imp. ' + fmtPct(ev.imp) : ''}${it.comReal ? '' : '*'}<br>Envío ${fmt$(ev.envio)}${it.envioReal ? '' : '*'}</div></td>
                <td class="comp-cell">${reglaHtml(it.precio, ev.comps.filter(c => c.precio > 0 && !c.viejo).map(c => c.precio))}${compsHtml(it, ev)}</td>
                <td class="comp-sug">${lista ? '<span class="status-badge bg-success comp-lista-badge"><i class="fa-solid fa-check"></i> Lista</span>' : ''}${sugerenciaHtml(it, ev)}${catalogoHtml(it, ev)}${it.costoIva > 0 && ev.margen != null ? `<button type="button" class="bot" data-act="corregir" data-sku="${esc(it.sku)}">Corregir precio</button>` : ''}</td>
            </tr>`;
        }).join('') || `<tr><td colspan="6" style="text-align:center; color:var(--text-secondary);">No hay filas para este filtro.</td></tr>`;

        pintarGrupos();
        $('comp-tipo-campo').hidden = !items.some(it => it.tipo === 'etman');
        const nListas = delTipo().filter(it => (!chkSoloStock.checked || it.stock > 0) && esLista(it.sku)).length;
        const optListas = selVista.querySelector('option[value="listas"]');
        if (optListas) optListas.textContent = `Listas (${nListas})`;
    }

    // ---------- publicaciones marcadas como "lista" (por cuenta) ----------
    const LISTAS_KEY = CUENTA.clave('competenciaML.listas.v1');
    let listas = (() => { try { return JSON.parse(localStorage.getItem(LISTAS_KEY)) || {}; } catch (e) { return {}; } })();
    const listaDe = (sku) => (listas[cuenta] || {})[sku] || null;
    const esLista = (sku) => !!listaDe(sku);
    function marcarLista(sku, marcada) {
        const l = listas[cuenta] || (listas[cuenta] = {});
        if (marcada) {
            const it = items.find(x => x.sku === sku);
            l[sku] = { fecha: hoy(), precio: it ? Math.round(it.precio) : null };
        } else delete l[sku];
        try { localStorage.setItem(LISTAS_KEY, JSON.stringify(listas)); } catch (e) { /* sin almacenamiento */ }
        render();
    }
    tbody.addEventListener('change', (e) => {
        const chk = e.target.closest('input[data-act="lista"]');
        if (chk) marcarLista(chk.dataset.sku, chk.checked);
    });

    // ---------- alta / edición de competidores ----------
    async function editarComp(sku, comp) {
        const it = items.find(x => x.sku === sku);
        const { value } = await Swal.fire({
            title: comp ? 'Editar competidor' : 'Agregar competidor',
            html: `<div class="comp-form">
                <div class="comp-form-prod">${esc(sku)} · ${esc(it ? it.desc : '')}${it ? `<br>Nuestro precio: <b>${fmt$(it.precio)}</b>` : ''}</div>
                <label>Link de la publicación o MLA</label>
                <input id="cf-ref" class="swal2-input" placeholder="https://articulo.mercadolibre.com.ar/MLA-... o MLA123456789" value="${esc(comp ? (comp.url || comp.mla) : '')}">
                <label>Precio del competidor ($)</label>
                <input id="cf-precio" class="swal2-input" inputmode="decimal" placeholder="98000" value="${comp && comp.precio ? Math.round(comp.precio) : ''}">
                <label>Vendedor (opcional)</label>
                <input id="cf-vend" class="swal2-input" placeholder="Nombre del vendedor" value="${esc(comp ? comp.vendedor || '' : '')}">
            </div>`,
            focusConfirm: false,
            showCancelButton: true,
            confirmButtonText: 'Guardar',
            cancelButtonText: 'Cancelar',
            didOpen: () => { const el = document.getElementById(comp ? 'cf-precio' : 'cf-ref'); if (el) { el.focus(); el.select(); } },
            preConfirm: () => {
                const ref = parseRef(document.getElementById('cf-ref').value);
                if (!ref) { Swal.showValidationMessage('Pegá el link de la publicación o su número MLA'); return false; }
                const precio = toNum(document.getElementById('cf-precio').value);
                if (precio != null && precio < 0) { Swal.showValidationMessage('Precio inválido'); return false; }
                return { ...ref, precio: precio || null, vendedor: document.getElementById('cf-vend').value.trim() };
            }
        });
        if (!value) return;
        if (comp) {
            // si cambió el MLA, se reemplaza el registro
            const list = store[sku] || [];
            const idx = list.findIndex(c => c.id === comp.id);
            const prevPrecio = comp.precio;
            const upd = { ...comp, ...value, fecha: value.precio !== prevPrecio ? hoy() : comp.fecha };
            if (idx !== -1) list[idx] = upd;
        } else {
            upsertComp(sku, { ...value, fecha: hoy() });
        }
        saveStore();
        render();
    }

    tbody.addEventListener('click', async (e) => {
        const btn = e.target.closest('button[data-act]');
        if (!btn) return;
        const sku = btn.dataset.sku;
        const act = btn.dataset.act;
        const comp = (store[sku] || []).find(c => c.id === btn.dataset.id);
        if (act === 'copy') { copySku(sku, btn); return; }
        if (act === 'corregir') { const it = items.find(x => x.sku === sku); corregirFila(btn, it, evaluar(it)); return; }
        if (act === 'add') editarComp(sku, null);
        else if (act === 'buscar') revisarSku(sku, null);
        else if (act === 'more') { expandidos.has(sku) ? expandidos.delete(sku) : expandidos.add(sku); render(); }
        else if (act === 'edit' && comp) editarComp(sku, comp);
        else if (act === 'del' && comp) {
            const ok = await Swal.fire({
                title: '¿Quitar competidor?',
                html: `${esc(comp.mla || comp.url)} de ${esc(sku)}` + (comp.auto && comp.mla ? '<br><small>No se va a volver a agregar en las próximas búsquedas automáticas.</small>' : ''),
                icon: 'question',
                showCancelButton: true, confirmButtonText: 'Quitar', cancelButtonText: 'Cancelar', confirmButtonColor: '#ef4444'
            });
            if (!ok.isConfirmed) return;
            store[sku] = (store[sku] || []).filter(c => c.id !== comp.id);
            if (!store[sku].length) delete store[sku];
            if (comp.auto && comp.mla) ignorar(sku, comp.mla);
            saveStore();
            render();
        }
    });

    // ---------- búsqueda automática en Mercado Libre (API oficial, vía /api/ml/*) ----------
    // Competidores que el usuario quitó: la búsqueda automática no los vuelve a agregar.
    // Nuestras otras cuentas de ML: nunca cuentan como competencia (la cuenta conectada se excluye sola).
    const VENDEDORES_PROPIOS = ['JUANCMARGARIASRL'];
    const IGNORE_KEY = CUENTA.clave('competenciaML.ignorados.v1');
    let ignorados = (() => { try { return JSON.parse(localStorage.getItem(IGNORE_KEY)) || {}; } catch (e) { return {}; } })();
    function ignorar(sku, mla) {
        (ignorados[sku] = ignorados[sku] || []).includes(mla) || ignorados[sku].push(mla);
        try { localStorage.setItem(IGNORE_KEY, JSON.stringify(ignorados)); } catch (e) { /* sin almacenamiento */ }
    }
    const estaIgnorado = (sku, mla) => (ignorados[sku] || []).includes(mla);

    const mlEstado = $('comp-ml-estado');
    const btnMlConectar = $('btn-comp-ml-conectar');
    const btnMlBuscar = $('btn-comp-ml-buscar');
    const mlProg = $('comp-ml-progreso');
    const mlProgFill = $('comp-ml-barra-fill');
    const mlProgTxt = $('comp-ml-progreso-txt');
    let mlConectado = false;
    let mlBuscando = false;

    let estadoMl = null;
    function pintarEstadoMl(st) {
        estadoMl = st;
        mlConectado = !!(st && st.conectado);
        btnMlConectar.hidden = mlConectado;
        btnMlBuscar.disabled = !mlConectado || mlBuscando;
        if (automatico()) {
            mlEstado.innerHTML = `Precios nuestros leídos el <b>${fmtFechaHora(deApp.leido)}</b>` + (deApp.competencia ? ` · competencia leída el <b>${fmtFechaHora(deApp.competencia)}</b>` : '') + '. Se actualiza sola todas las mañanas.';
        } else if (!st) {
            mlEstado.innerHTML = 'La búsqueda automática funciona en la página publicada (<b>analizador-stock-ml.vercel.app</b>), no en una copia local.';
            btnMlConectar.hidden = true;
        } else if (mlConectado) {
            mlEstado.innerHTML = `Conectado a Mercado Libre${st.nickname ? ` como <b>${esc(st.nickname)}</b>` : ''}` +
                (typeof ultima !== 'undefined' && ultima && ultima.fecha ? ` · precios actualizados el <b>${fmtFechaHora(ultima.fecha)}</b> (se actualizan solos una vez por día)` : '') +
                ` · <a href="#" id="comp-ml-salir">desconectar</a>`;
        } else if (st.configurado === false) {
            mlEstado.innerHTML = `Falta configurar la app de Mercado Libre en Vercel (ML_CLIENT_ID y ML_CLIENT_SECRET). URL de retorno: <code>${esc(st.redirectUri || '')}</code>`;
            btnMlConectar.hidden = true;
        } else {
            mlEstado.textContent = 'No conectado: conectá la cuenta de Mercado Libre para buscar competidores automáticamente.';
        }
    }
    // Un solo pedido de estado a la vez: dos en paralelo podían renovar el token de ML al mismo
    // tiempo (es de un solo uso) y la conexión se perdía.
    let estadoEnCurso = null;
    function consultarEstadoMl() {
        if (estadoEnCurso) return estadoEnCurso;
        estadoEnCurso = (async () => {
            try {
                const r = await fetch('/api/ml/status', { credentials: 'same-origin', cache: 'no-store' });
                const ct = r.headers.get('content-type') || '';
                pintarEstadoMl(r.ok && ct.includes('json') ? await r.json() : null);
            } catch (e) { pintarEstadoMl(null); }
        })().finally(() => { estadoEnCurso = null; });
        return estadoEnCurso;
    }

    mlEstado.addEventListener('click', async (e) => {
        if (e.target.id !== 'comp-ml-salir') return;
        e.preventDefault();
        await fetch('/api/ml/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
        consultarEstadoMl();
    });

    // El login se hace en una ventana emergente para no perder los Excel ya cargados.
    btnMlConectar.addEventListener('click', () => {
        const w = window.open('/api/ml/login', 'ml-login', 'width=620,height=760');
        if (!w) location.href = '/api/ml/login';
    });
    window.addEventListener('message', (e) => {
        if (e.origin !== location.origin || !e.data || e.data.tipo !== 'ml-login') return;
        if (e.data.ok) {
            // Recién conectado y con datos cargados: arranca la búsqueda sola.
            consultarEstadoMl().then(() => {
                if (items.length) buscarCompetidoresMl();
                else Swal.fire({ title: 'Mercado Libre conectado', icon: 'success', timer: 1600, showConfirmButton: false });
            });
        }
        else Swal.fire('No se pudo conectar', e.data.mensaje || '', 'error');
    });

    // ---------- carga guiada, de a un SKU ----------
    // ML no deja traer los vendedores por API ni leer su web desde el servidor (pide verificación),
    // así que se abre el producto en el navegador del usuario, se pegan los links y quedan guardados.
    function urlBusquedaMl(it) {
        const cat = catalogos[it.sku];
        if (cat) return 'https://www.mercadolibre.com.ar/p/' + cat;
        const q = String(it.title || it.desc || it.sku).normalize('NFD').replace(/[̀-ͯ]/g, '')
            .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
        return 'https://listado.mercadolibre.com.ar/' + q;
    }
    // Cada línea: link o MLA, y opcionalmente el precio y el vendedor.  Ej: https://... 98000 Gomería Pérez
    function parsearLineas(texto) {
        const out = [];
        String(texto || '').split(/\r?\n/).forEach(l => {
            const partes = l.trim().split(/\s+/);
            const ref = parseRef(partes[0]);
            if (!ref) return;
            const resto = partes.slice(1);
            const precio = resto.length ? toNum(resto[0]) : null;
            const vendedor = (precio != null ? resto.slice(1) : resto).join(' ');
            out.push({ ...ref, precio: precio > 0 ? precio : null, vendedor });
        });
        return out;
    }
    // Devuelve 'guardado' | 'saltar' | 'cancelar'
    async function revisarSku(sku, progreso) {
        const it = items.find(x => x.sku === sku);
        if (!it) return 'saltar';
        const url = urlBusquedaMl(it);
        const abrir = () => window.open(url, 'ml-competencia');
        if (!progreso) abrir();   // desde el botón de la fila: es un clic del usuario, abre directo
        const { value, dismiss } = await Swal.fire({
            title: progreso ? `SKU ${progreso.n} de ${progreso.total}` : 'Cargar competidores',
            width: 680,
            html: `<div class="comp-form">
                <div class="comp-form-prod"><b>${esc(it.sku)}</b> · ${esc(it.desc)}<br>Nuestro precio: <b>${fmt$(it.precio)}</b></div>
                <p style="margin:.4rem 0;"><a href="${esc(url)}" target="_blank" rel="noopener noreferrer" id="cf-abrir">
                    <i class="fa-solid fa-arrow-up-right-from-square"></i> ${catalogos[it.sku] ? 'Abrir el producto en Mercado Libre' : 'Buscar en Mercado Libre (este SKU no tiene catálogo guardado)'}</a></p>
                <label>Pegá un competidor por línea: <i>link</i> y, si querés, <i>precio</i> y <i>vendedor</i></label>
                <textarea id="cf-lineas" class="swal2-textarea" rows="6" style="font-size:.8rem;" placeholder="https://articulo.mercadolibre.com.ar/MLA-123456789 98000 Gomería Pérez&#10;MLA987654321 101500"></textarea>
                ${compsOf(it.sku).length ? `<small>Ya tiene ${compsOf(it.sku).length} guardado(s); los nuevos se suman.</small>` : ''}
            </div>`,
            showCancelButton: true, showDenyButton: !!progreso,
            confirmButtonText: progreso ? 'Guardar y siguiente' : 'Guardar',
            denyButtonText: 'Saltar',
            cancelButtonText: progreso ? 'Terminar' : 'Cancelar',
            didOpen: () => {
                const a = document.getElementById('cf-abrir');
                // con la cola: se abre solo en el primer intento; si el navegador lo bloquea queda el link
                if (progreso) { try { abrir(); } catch (e) { /* queda el link */ } }
                const t = document.getElementById('cf-lineas'); if (t) t.focus();
                void a;
            },
            preConfirm: () => {
                const lista = parsearLineas(document.getElementById('cf-lineas').value);
                if (!lista.length) { Swal.showValidationMessage('Pegá al menos un link o MLA (usá Saltar si no hay)'); return false; }
                return lista;
            }
        });
        if (value) {
            value.forEach(c => upsertComp(sku, { ...c, fecha: hoy() }));
            saveStore();
            render();
            return 'guardado';
        }
        return dismiss === Swal.DismissReason.cancel ? 'cancelar' : 'saltar';
    }
    $('btn-comp-uno-por-uno').addEventListener('click', async () => {
        if (!items.length) { Swal.fire('Primero cargá los Excel', 'Subí las publicaciones y el stock para ver los SKU.', 'info'); return; }
        const pendientes = items.filter(it => (!chkSoloStock.checked || it.stock > 0) && !it.sinSku && !todosComps(it).length)
            .sort((a, b) => (b.ventas || 0) - (a.ventas || 0) || b.stock - a.stock);
        if (!pendientes.length) { Swal.fire('Todo cargado', 'Todos los SKU ya tienen al menos un competidor guardado.', 'success'); return; }
        let hechos = 0;
        for (let i = 0; i < pendientes.length; i++) {
            const r = await revisarSku(pendientes[i].sku, { n: i + 1, total: pendientes.length });
            if (r === 'cancelar') break;
            if (r === 'guardado') hechos++;
        }
        Swal.fire({ toast: true, position: 'top-end', timer: 4000, showConfirmButton: false, icon: 'success', title: `Se cargaron competidores de ${hechos} SKU` });
    });

    // ---------- lectura de vendedores con la extensión de Chrome (carpeta /extension) ----------
    const hayExtension = () => document.documentElement.dataset.mlcomp === '1';
    let cancelarMl = false, cancelarExt = null;   // para frenar la búsqueda al cambiar de cuenta
    function leerConExtension(catalogosPedidos, alAvanzar) {
        return new Promise((resolve) => {
            const id = 'x' + Date.now();
            const datos = {};
            let terminado = false;
            let timer = null;
            const on = (e) => {
                if (e.source !== window || !e.data || e.data.tipo !== 'mlcomp-resp' || e.data.id !== id) return;
                const m = e.data;
                if (m.datos) { Object.assign(datos, m.datos); if (alAvanzar) alAvanzar(m.hechos, m.total); }
                if (m.fin) fin(m.error || null);
                else if (m.desconectado) fin('se cortó la conexión con la extensión');
            };
            const fin = (error) => {
                if (terminado) return;
                terminado = true;
                cancelarExt = null;
                if (error === 'cancelada') window.postMessage({ tipo: 'mlcomp-cancelar', id }, location.origin);
                window.removeEventListener('message', on);
                clearTimeout(timer);
                resolve({ datos, error });
            };
            cancelarExt = () => fin('cancelada');
            timer = setTimeout(() => fin('tardó demasiado'), 40 * 60000);
            window.addEventListener('message', on);
            window.postMessage({ tipo: 'mlcomp-pedir', id, catalogos: catalogosPedidos }, location.origin);
        });
    }
    // Publicaciones nuestras (ambas cuentas): no cuentan como competencia
    const esPropia = (o, it) => o.sellerId === '1159238698' || /NEUMATICOS NUEVOS|MARGARIA/i.test(o.vendedor || '') || it.mlas.includes(o.mla);
    async function escanearConExtension(lista, resumen) {
        const conCat = lista.filter(it => catalogos[it.sku]);
        const cats = [...new Set(conCat.map(it => catalogos[it.sku]))];
        if (!cats.length) return null;
        mlProgTxt.textContent = `Leyendo vendedores en Mercado Libre... 0 de ${cats.length} productos`;
        const r = await leerConExtension(cats, (h, t) => {
            mlProgTxt.textContent = `Leyendo vendedores en Mercado Libre... ${h} de ${t} productos`;
            mlProgFill.style.width = `${Math.round(h / t * 100)}%`;
        });
        const resultados = {};
        conCat.forEach(it => {
            const d = r.datos[catalogos[it.sku]];
            if (!d || !d.ofertas) return;   // sin lectura: no se toca lo que ya había
            const comps = d.ofertas.filter(o => !esPropia(o, it))
                .map(o => ({ mla: o.mla, precio: o.precio, vendedor: o.vendedor, full: o.full }))
                .sort((a, b) => a.precio - b.precio);
            resultados[it.sku] = { catalogo: [catalogos[it.sku]], competidores: comps, ...(comps.length ? {} : { motivo: 'sin_competidores' }) };
        });
        aplicarResultadosMl(conCat, { resultados, seguidos: {} }, resumen);
        saveStore();
        render();
        return r.error;
    }

    const TAMANO_LOTE = 10;
    // Última actualización de precios y lo que cambió en ella
    // (una por cuenta: cada cuenta tiene sus propios SKU)
    const ultimaKey = () => CUENTA.clave(cuenta === 'principal' ? 'competenciaML.ultima.v1' : 'competenciaML.ultima.sec.v1');
    let ultima = null;
    function cargarUltima() {
        try { ultima = JSON.parse(localStorage.getItem(ultimaKey())) || null; } catch (e) { ultima = null; }
    }
    cargarUltima();
    const HORAS_ACTUALIZACION = 20;   // "una vez por día"
    const tocaActualizar = () => !ultima || !ultima.fecha || (Date.now() - new Date(ultima.fecha).getTime()) > HORAS_ACTUALIZACION * 3600000;

    // Comisión y envío reales de nuestra publicación más barata de cada SKU (ML sí permite
    // consultarlos porque son publicaciones propias). Si falla, quedan los valores aproximados.
    async function traerCostosML(lote) {
        try {
            const r = await fetch('/api/ml/costos', {
                method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mlas: lote.map(it => it.mla) })
            });
            if (!r.ok) return;
            const data = await r.json();
            Object.entries(data.costos || {}).forEach(([mla, c]) => {
                costosML[mla] = { comisionPct: c.comisionPct, cargoFijo: c.cargoFijo, envio: c.envio, logistica: c.logistica, fecha: hoy() };
            });
            try { localStorage.setItem(COSTOS_KEY, JSON.stringify(costosML)); } catch (e) { /* sin almacenamiento */ }
        } catch (e) { console.warn('No se pudieron traer los costos de ML', e); }
    }

    btnMlBuscar.addEventListener('click', () => buscarCompetidoresMl());
    async function buscarCompetidoresMl(opciones = {}) {
        if (!items.length || mlBuscando || !mlConectado) return;
        const automatica = !!opciones.automatica;
        const lista = items.filter(it => !chkSoloStock.checked || it.stock > 0);
        const lotes = [];
        for (let i = 0; i < lista.length; i += TAMANO_LOTE) lotes.push(lista.slice(i, i + TAMANO_LOTE));
        // Cuenta secundaria: ML solo deja leer publicaciones de la cuenta conectada (la principal),
        // así que el producto de catálogo se busca con las publicaciones principales del mismo SKU.
        const mlasPrincipal = {};
        if (cuenta !== 'principal') (pubsCuenta.principal || []).forEach(p => (mlasPrincipal[p.baseSku] = mlasPrincipal[p.baseSku] || []).push(p.mla));

        mlBuscando = true;
        btnMlBuscar.disabled = true;
        mlProg.hidden = false;
        const resumen = { conComp: 0, nuevos: 0, sinCatalogo: [], sinComp: 0, actualizados: 0, errores: 0, cambios: [], hayAnterior: !!(ultima && ultima.fecha), noActualizables: 0, motivos: {} };
        let hechos = 0;
        let abortado = null;
        for (const lote of lotes) {
            if (cancelarMl) break;
            mlProgTxt.textContent = `${automatica ? 'Actualización diaria: ' : ''}Buscando en Mercado Libre... ${hechos} de ${lista.length} SKU`;
            mlProgFill.style.width = `${Math.round(hechos / lista.length * 100)}%`;
            // competidores cargados a mano en este lote: se les actualiza el precio
            const seguir = [];   // ML no deja consultar publicaciones ajenas: los manuales se actualizan desde el catálogo
            let data;
            try {
                const r = await fetch('/api/ml/competidores', {
                    method: 'POST', credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ skus: lote.map(it => ({ sku: it.sku, mlas: [...it.mlas, ...(mlasPrincipal[it.sku] || [])],
                        // la cuenta secundaria no se puede leer: el catálogo se busca por el título
                        ...(cuenta !== 'principal' ? { titulo: it.title } : {}) })), seguir })
                });
                data = await r.json().catch(() => ({}));
                if (r.status === 401) { abortado = data.error || 'Se perdió la conexión con Mercado Libre.'; break; }
                if (!r.ok) throw new Error(data.error || `Error ${r.status}`);
            } catch (err) {
                console.error(err);
                resumen.errores += lote.length;
                hechos += lote.length;
                continue;
            }
            aplicarResultadosMl(lote, data, resumen);
            if (cuenta === 'principal') await traerCostosML(lote);
            hechos += lote.length;
            saveStore();
            render();
        }
        // ML no deja traer los vendedores por API (403): si está instalada la extensión de Chrome, los lee
        // desde el navegador (con la sesión del usuario) en la página pública de cada producto de catálogo.
        let errorExtension = null;
        if (!abortado && !cancelarMl && hayExtension()) errorExtension = await escanearConExtension(lista, resumen);
        mlBuscando = false;
        mlProg.hidden = true;
        construir();   // recalcula con los costos reales de ML recién traídos
        render();
        consultarEstadoMl();
        if (cancelarMl) { cancelarMl = false; return; }   // se cortó para cambiar de cuenta: lo leído quedó guardado
        if (abortado) { Swal.fire('Búsqueda interrumpida', abortado, 'warning'); return; }
        if (errorExtension === 'verificacion') {
            Swal.fire({ title: 'Mercado Libre pidió una verificación', icon: 'warning',
                html: 'Abrí <b>mercadolibre.com.ar</b> en otra pestaña, resolvé la verificación que te muestre y volvé a tocar <b>Buscar competidores en ML</b>. Lo que ya se leyó quedó guardado.' });
        } else if (errorExtension) {
            Swal.fire({ title: 'La extensión no pudo terminar', icon: 'warning',
                html: `Motivo: ${esc(errorExtension)}.<br>Recargá esta página y la extensión (chrome://extensions) y probá de nuevo.` });
        }
        const consultadosMl = Object.values(resumen.motivos).reduce((a, b) => a + b, 0);
        const bloqueadoMl = !resumen.conComp && consultadosMl > 0 && (resumen.motivos.error_403 || 0) > 0;
        if (bloqueadoMl) { try { localStorage.setItem(BLOQUEO_KEY, new Date().toISOString()); } catch (e) { /* sin almacenamiento */ } }
        // Con ML bloqueado no se pisa la última actualización (puede venir de una importación de competidores)
        if (resumen.errores < lista.length && !bloqueadoMl) {
            ultima = { fecha: new Date().toISOString(), cambios: resumen.cambios, anterior: ultima ? ultima.fecha : null };
            try { localStorage.setItem(ultimaKey(), JSON.stringify(ultima)); } catch (e) { /* sin almacenamiento */ }
            pintarCambios();
            consultarEstadoMl();
        }
        // Ningún SKU con competidores: algo anda mal con ML. Se muestra qué respondió en cada paso.
        if (!resumen.conComp && lista.length - resumen.errores > 0) {
            const consultados = Object.values(resumen.motivos).reduce((a, b) => a + b, 0);
            // ML bloquea la lista de vendedores del catálogo (403 desde nov-2026)
            if (consultados && (resumen.motivos.error_403 || 0) > 0) {
                mlBloqueado = true;
                pintarBloqueoMl();
                if (!automatica) Swal.fire({
                    title: 'Mercado Libre bloqueó la búsqueda automática', icon: 'warning', width: 640,
                    html: `<div style="text-align:left; font-size:.92rem;">ML ya no deja que nuestra app consulte qué otros vendedores hay en cada catálogo ` +
                        `(responde <b>403 UNAUTHORIZED</b>). No es un error del sistema: es una restricción de Mercado Libre.<br><br>` +
                        `Usá <b>Cargar uno por uno</b>: se abre cada producto en Mercado Libre, pegás los links de los competidores y quedan guardados para las próximas veces. ` +
                        `También podés usar <b>+ Competidor</b> o <b>Importar competidores</b> (Excel). ` +
                        `La comparación, los colores, el margen y lo que recibimos siguen funcionando igual.</div>`
                });
                return;
            }
            mostrarDiagnostico(lista[0], resumen);
            return;
        }
        if (automatica) {
            const c = resumen.cambios;
            const n = (t) => c.filter(x => x.tipo === t).length;
            Swal.fire({
                toast: true, position: 'top-end', timer: 7000, showConfirmButton: false, icon: 'success',
                title: 'Precios de la competencia actualizados',
                text: resumen.hayAnterior ? `${n('bajo')} bajaron · ${n('subio')} subieron · ${n('nuevo')} nuevos · ${n('salio')} dejaron de vender` : ''
            });
            return;
        }
        Swal.fire({
            title: 'Búsqueda terminada',
            html: `Se encontraron competidores para <b>${resumen.conComp}</b> SKU (${resumen.nuevos} publicaciones nuevas).` +
                (resumen.actualizados ? `<br>Se actualizó el precio de <b>${resumen.actualizados}</b> competidores cargados a mano.` : '') +
                (resumen.noActualizables ? `<br><span style="color:var(--ojo);">${resumen.noActualizables} competidores cargados a mano no están en el catálogo de ML: su precio no se puede actualizar solo (editalo a mano si cambió).</span>` : '') +
                (resumen.sinComp ? `<br>${resumen.sinComp} SKU están en catálogo pero sin otros vendedores.` : '') +
                (resumen.sinCatalogo.length ? `<br><span style="color:var(--ojo);">${resumen.sinCatalogo.length} SKU no están en el catálogo de ML: a esos hay que cargarles los competidores a mano.</span>` : '') +
                (resumen.errores ? `<br><span style="color:var(--mal);">${resumen.errores} SKU no se pudieron consultar (probá de nuevo).</span>` : ''),
            icon: resumen.errores ? 'warning' : 'success'
        });
    }

    // Si ML bloqueó la búsqueda (403) en la última semana, no se reintenta sola cada día
    const BLOQUEO_KEY = 'competenciaML.mlbloqueado.v1';
    const bloqueoReciente = () => { try { const f = localStorage.getItem(BLOQUEO_KEY); return !!f && Date.now() - new Date(f).getTime() < 7 * 86400000; } catch (e) { return false; } };
    let mlBloqueado = bloqueoReciente();
    function pintarBloqueoMl() {
        if (automatico() || !mlBloqueado || document.getElementById('comp-ml-bloqueo')) return;
        mlEstado.parentElement.insertAdjacentHTML('afterend', `<div id="comp-ml-bloqueo" class="comp-ml-bloqueo"><i class="fa-solid fa-triangle-exclamation"></i>
            Mercado Libre bloqueó la consulta de vendedores del catálogo (403): la búsqueda automática no trae competidores. Cargalos a mano con <b>+ Competidor</b> o <b>Importar competidores</b>.</div>`);
    }
    const MOTIVOS = {
        error_403: 'Mercado Libre bloqueó la lista de vendedores del catálogo (403)',
        no_encontrada: 'ML no devolvió nuestra publicación', sin_catalogo: 'la publicación no está en catálogo',
        sin_competidores: 'catálogo sin otros vendedores', sin_ganador: 'el producto de catálogo no tiene publicaciones activas'
    };
    async function mostrarDiagnostico(it, resumen) {
        let diag = null;
        try {
            const r = await fetch('/api/ml/diag?mla=' + encodeURIComponent(it.mla), { credentials: 'same-origin', cache: 'no-store' });
            diag = await r.json();
        } catch (e) { diag = { error: e.message }; }
        const motivos = Object.entries(resumen.motivos).map(([m, n]) => `<li>${n} SKU: ${esc(MOTIVOS[m] || m)}</li>`).join('');
        Swal.fire({
            title: 'No se encontraron competidores', icon: 'warning', width: 760,
            html: `<div style="text-align:left; font-size:.9rem;">Ningún SKU trajo competidores. Lo que respondió Mercado Libre:` +
                `<ul style="margin:.5rem 0 1rem 1.2rem;">${motivos || '<li>sin detalle</li>'}</ul>` +
                `Diagnóstico con la publicación <b>${esc(it.mla)}</b> (${esc(it.sku)}). Sacale una captura y mandásela a quien mantiene el sistema:` +
                `<pre style="max-height:300px; overflow:auto; background:var(--zona); padding:.6rem; border-radius:6px; font-size:.72rem; white-space:pre-wrap;">${esc(JSON.stringify(diag, null, 1))}</pre></div>`
        });
    }

    function aplicarResultadosMl(lote, data, resumen) {
        const res = data.resultados || {};
        const seg = data.seguidos || {};
        lote.forEach(it => {
            const r = res[it.sku];
            if (!r) return;
            if (r.catalogo && r.catalogo.length) { catalogos[it.sku] = r.catalogo[0]; guardarCatalogos(); }
            // Con ML bloqueado (403) no vino ninguna lista: no se pisan los competidores que ya había guardados
            if (r.motivo === 'error_403') { resumen.motivos.error_403 = (resumen.motivos.error_403 || 0) + 1; return; }
            const manuales = (store[it.sku] || []).filter(c => !c.auto);
            // Actualiza precio de los cargados a mano
            const anotar = (tipo, c, antes, ahora) => resumen.cambios.push({
                tipo, sku: it.sku, desc: it.desc, vendedor: c.vendedor || '', mla: c.mla, url: c.url,
                antes: antes || null, ahora: ahora || null, nuestro: it.precio
            });
            // ML no deja consultar publicaciones ajenas una por una, pero si el competidor
            // manual está en el catálogo, su precio actual viene en la búsqueda por catálogo.
            const delCatalogo = new Map((r.competidores || []).map(c => [c.mla, c]));
            manuales.forEach(c => {
                const s = (c.mla && delCatalogo.get(c.mla)) || (c.mla && seg[c.mla]);
                delete c.precioAnterior;
                if (s && s.precio > 0) {
                    if (s.precio !== c.precio) {
                        c.fecha = hoy();
                        if (c.precio > 0) { c.precioAnterior = c.precio; anotar(s.precio < c.precio ? 'bajo' : 'subio', c, c.precio, s.precio); }
                    }
                    c.precio = s.precio;
                    if (!c.vendedor && s.vendedor) c.vendedor = s.vendedor;
                    resumen.actualizados++;
                } else if (c.mla && !hayExtension()) resumen.noActualizables++;
            });
            // Los automáticos se reemplazan por los de esta búsqueda
            const previos = new Map((store[it.sku] || []).filter(c => c.auto).map(c => [c.mla, c]));
            const manualesMla = new Set(manuales.map(c => c.mla));
            const nuevos = (r.competidores || [])
                .filter(c => !manualesMla.has(c.mla) && !estaIgnorado(it.sku, c.mla) &&
                    !VENDEDORES_PROPIOS.includes(String(c.vendedor || '').toUpperCase()))
                .map(c => {
                    const prev = previos.get(c.mla);
                    if (!prev) resumen.nuevos++;
                    const comp = {
                        id: prev ? prev.id : Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                        mla: c.mla,
                        url: 'https://articulo.mercadolibre.com.ar/MLA-' + c.mla.replace(/^MLA/, ''),
                        precio: c.precio,
                        vendedor: c.vendedor || '',
                        full: !!c.full,
                        auto: true,
                        fecha: prev && prev.precio === c.precio ? prev.fecha : hoy()
                    };
                    // Solo se registran cambios si ya había una búsqueda anterior para comparar
                    if (resumen.hayAnterior) {
                        if (prev && prev.precio > 0 && prev.precio !== c.precio) {
                            comp.precioAnterior = prev.precio;
                            anotar(c.precio < prev.precio ? 'bajo' : 'subio', comp, prev.precio, c.precio);
                        } else if (!prev && previos.size) anotar('nuevo', comp, null, c.precio);
                    }
                    return comp;
                });
            if (resumen.hayAnterior) {
                const ahora = new Set(nuevos.map(c => c.mla));
                previos.forEach((c, mla) => { if (!ahora.has(mla) && !estaIgnorado(it.sku, mla)) anotar('salio', c, c.precio, null); });
            }
            const todos = manuales.concat(nuevos);
            if (todos.length) store[it.sku] = todos; else delete store[it.sku];
            if (r.motivo) resumen.motivos[r.motivo] = (resumen.motivos[r.motivo] || 0) + 1;
            if (nuevos.length) resumen.conComp++;
            else if (r.motivo === 'sin_catalogo' || r.motivo === 'no_encontrada') resumen.sinCatalogo.push(it.sku);
            else resumen.sinComp++;
        });
    }

    // Panel "Cambios en la última actualización"
    function pintarCambios() {
        const box = $('comp-cambios');
        if (automatico() || !ultima || !ultima.fecha || !ultima.anterior) { box.hidden = true; return; }
        const c = ultima.cambios || [];
        const n = (t) => c.filter(x => x.tipo === t).length;
        box.hidden = false;
        $('comp-cambios-resumen').innerHTML =
            `<i class="fa-solid fa-chart-line"></i> Cambios de la competencia entre el ${fmtFechaHora(ultima.anterior)} y el ${fmtFechaHora(ultima.fecha)}: ` +
            `<span class="cb-baja">↓ ${n('bajo')} bajaron</span> · <span class="cb-sube">↑ ${n('subio')} subieron</span> · ` +
            `<span>＋ ${n('nuevo')} nuevos</span> · <span>− ${n('salio')} dejaron de vender</span>`;
        if (!c.length) { $('comp-cambios-body').innerHTML = '<p class="comp-muted">No hubo cambios de precio.</p>'; return; }
        const ordenTipo = { bajo: 0, nuevo: 1, subio: 2, salio: 3 };
        const variacion = (x) => x.antes && x.ahora ? (x.ahora - x.antes) / x.antes : 0;
        const filas = c.slice().sort((a, b) => ordenTipo[a.tipo] - ordenTipo[b.tipo] || variacion(a) - variacion(b)).slice(0, 150);
        const TIPO = { bajo: '↓ Bajó', subio: '↑ Subió', nuevo: '＋ Nuevo', salio: '− Dejó de vender' };
        $('comp-cambios-body').innerHTML = `<table class="comp-cambios-tabla"><thead><tr>
                <th>Cambio</th><th>SKU</th><th>Producto</th><th>Vendedor</th><th style="text-align:right;">Antes</th>
                <th style="text-align:right;">Ahora</th><th style="text-align:right;">Variación</th><th>¿Nos gana?</th></tr></thead><tbody>` +
            filas.map(x => {
                const nosGana = x.ahora && x.nuestro > x.ahora;
                return `<tr class="cb-${x.tipo}">
                    <td>${TIPO[x.tipo]}</td><td>${esc(x.sku)}</td><td>${esc(x.desc)}</td>
                    <td><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.vendedor || x.mla)}</a></td>
                    <td style="text-align:right;">${fmt$(x.antes)}</td><td style="text-align:right;">${fmt$(x.ahora)}</td>
                    <td style="text-align:right;">${x.antes && x.ahora ? fmtPct(variacion(x)) : '—'}</td>
                    <td>${x.ahora ? (nosGana ? '<b class="text-danger">Sí</b>' : 'No') : '—'}</td></tr>`;
            }).join('') + '</tbody></table>' + (c.length > filas.length ? `<p class="comp-muted">Se muestran ${filas.length} de ${c.length} cambios.</p>` : '');
    }

    // ---------- botones ----------
    btnProcess.addEventListener('click', () => {
        construir();
        render();
        resultsPanel.classList.remove('hidden');
        // Con Mercado Libre conectado, los competidores se buscan solos (sin tocar el botón).
        if (mlConectado) {
            $('results-panel-comp').scrollIntoView({ behavior: 'smooth', block: 'start' });
            buscarCompetidoresMl();
            return;
        }
        const sinCosto = items.filter(it => it.costoBase == null).length;
        const cargados = Object.keys(store).length;
        Swal.fire({
            title: '¡Listo!',
            html: `Se armaron <b>${items.length}</b> SKU a partir de ${pubs.length} publicaciones.` +
                (sinCosto ? `<br><span style="color:var(--ojo);">${sinCosto} SKU no están en el stock del sistema (sin costo).</span>` : '') +
                `<br>Comisión real en <b>${items.filter(i => i.comReal).length}</b> SKU y envío real en <b>${items.filter(i => i.envioReal).length}</b>; el resto es aproximado (marcado con *).` +
                `<br><br>${cargados ? `Hay competidores guardados para <b>${cargados}</b> SKU.` : 'Todavía no hay competidores cargados: usá el botón <b>+ Competidor</b> en cada fila o <b>Importar competidores</b>.'}`,
            icon: 'success'
        });
    });

    [inBuscar, selTipo, selVista, chkSoloStock, selOrden].forEach(el => {
        const ev = (el.type === 'text' || el.type === 'number') ? 'input' : 'change';
        el.addEventListener(ev, () => { if (items.length) render(); });
    });

    // Exportar competidores (respaldo / pasar a otra PC)
    $('btn-comp-export').addEventListener('click', () => {
        const rows = [];
        Object.keys(store).sort().forEach(sku => {
            const it = items.find(x => x.sku === sku);
            store[sku].forEach(c => rows.push({
                'SKU': sku, 'Producto': it ? it.desc : '', 'Link': c.url, 'MLA': c.mla,
                'Vendedor': c.vendedor || '', 'Precio': c.precio || '', 'Fecha precio': c.fecha || ''
            }));
        });
        if (!rows.length) { Swal.fire({ title: 'Sin competidores', text: 'Todavía no cargaste ningún competidor.', icon: 'info' }); return; }
        const ws = XLSX.utils.json_to_sheet(rows);
        ws['!cols'] = [{ wch: 14 }, { wch: 40 }, { wch: 60 }, { wch: 16 }, { wch: 20 }, { wch: 12 }, { wch: 12 }];
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Competidores');
        XLSX.writeFile(wb, `Competidores_ML_${hoy()}.xlsx`);
    });

    // Importar competidores: columnas SKU + (Link o MLA) [+ Vendedor, Precio, Fecha precio]
    const fileImport = $('file-comp-import');
    $('btn-comp-import').addEventListener('click', () => fileImport.click());
    fileImport.addEventListener('change', () => {
        const file = fileImport.files[0];
        fileImport.value = '';
        if (!file) return;
        const reader = new FileReader();
        reader.onload = (e) => {
            try {
                const wb = XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
                const h = findHeader(rows, ['SKU']);
                if (h === -1) throw new Error("El Excel necesita una columna 'SKU' y otra 'Link' o 'MLA'.");
                const up = rows[h].map(c => String(c).trim().toUpperCase());
                const cSku = up.indexOf('SKU');
                const cLink = up.findIndex(x => x.startsWith('LINK') || x === 'URL');
                const cMla = up.findIndex(x => x === 'MLA' || x.startsWith('MLA'));
                const cVend = up.findIndex(x => x.startsWith('VENDEDOR'));
                const cPrecio = up.findIndex(x => x.startsWith('PRECIO'));
                const cFecha = up.findIndex(x => x.startsWith('FECHA'));
                const cFull = up.findIndex(x => x === 'FULL');
                if (cLink === -1 && cMla === -1) throw new Error("El Excel necesita una columna 'Link' o 'MLA'.");
                // Se agrupa por SKU: así, al volver a importar, se sabe quién cambió el precio, quién es nuevo y quién ya no está
                const porSku = new Map();
                for (let i = h + 1; i < rows.length; i++) {
                    const r = rows[i];
                    const sku = normSku(r[cSku]);
                    const ref = parseRef((cLink !== -1 && r[cLink]) ? r[cLink] : (cMla !== -1 ? r[cMla] : ''));
                    if (!sku || !ref) continue;
                    const precio = cPrecio !== -1 ? toNum(r[cPrecio]) : null;
                    const fecha = cFecha !== -1 && /^\d{4}-\d{2}-\d{2}$/.test(String(r[cFecha])) ? String(r[cFecha]) : hoy();
                    const full = cFull !== -1 && /^(S[IÍ]|1|TRUE|X)$/i.test(String(r[cFull]).trim());
                    if (!porSku.has(sku)) porSku.set(sku, []);
                    porSku.get(sku).push({ ...ref, precio: precio || null, vendedor: cVend !== -1 ? String(r[cVend] || '').trim() : '', fecha, full });
                }
                let n = 0;
                const cambios = [];
                const itemDe = new Map(items.map(it => [it.sku, it]));
                porSku.forEach((filasSku, sku) => {
                    const it = itemDe.get(sku);
                    const anotar = (tipo, c, antes, ahora) => cambios.push({ tipo, sku, desc: it ? it.desc : '', vendedor: c.vendedor || '', mla: c.mla, url: c.url, antes, ahora, nuestro: it ? it.precio : null });
                    const previos = store[sku] || [];
                    const habiaImportados = previos.some(c => c.importado);
                    const enArchivo = new Set(filasSku.map(c => c.mla || c.url));
                    // Los que vinieron de una importación anterior y ya no están en el archivo: dejaron de competir
                    previos.filter(c => c.importado && !enArchivo.has(c.mla || c.url)).forEach(c => anotar('salio', c, c.precio, null));
                    store[sku] = previos.filter(c => !c.importado || enArchivo.has(c.mla || c.url));
                    filasSku.forEach(nuevo => {
                        const prev = store[sku].find(c => (nuevo.mla && c.mla === nuevo.mla) || (!nuevo.mla && c.url === nuevo.url));
                        const datos = { ...nuevo, importado: true };
                        delete datos.precioAnterior;
                        if (prev && prev.precio > 0 && nuevo.precio > 0 && prev.precio !== nuevo.precio) {
                            datos.precioAnterior = prev.precio;
                            anotar(nuevo.precio < prev.precio ? 'bajo' : 'subio', nuevo, prev.precio, nuevo.precio);
                        } else if (prev) {
                            datos.fecha = prev.fecha || nuevo.fecha;   // mismo precio: se mantiene la fecha desde la que está así
                        } else if (habiaImportados) anotar('nuevo', nuevo, null, nuevo.precio);
                        if (prev) Object.assign(prev, datos, { id: prev.id }); else upsertComp(sku, datos);
                        n++;
                    });
                    if (!store[sku].length) delete store[sku];
                });
                saveStore();
                if (cambios.length || [...porSku.values()].length) {
                    ultima = { fecha: new Date().toISOString(), cambios, anterior: ultima ? ultima.fecha : null };
                    try { localStorage.setItem(ultimaKey(), JSON.stringify(ultima)); } catch (e) { /* sin almacenamiento */ }
                    pintarCambios();
                }
                if (items.length) render();
                const k = (t) => cambios.filter(x => x.tipo === t).length;
                Swal.fire({
                    title: 'Importado', icon: 'success',
                    html: `Se cargaron <b>${n}</b> competidores para <b>${porSku.size}</b> SKU.` +
                        (cambios.length ? `<br><br>Respecto de la carga anterior: <b style="color:var(--bien);">${k('bajo')} bajaron</b> · <b style="color:var(--mal);">${k('subio')} subieron</b> · ${k('nuevo')} nuevos · ${k('salio')} ya no están.<br><small>Los que cambiaron muestran una flecha ↓/↑ al lado del precio y están en el panel de cambios.</small>` : '')
                });
            } catch (err) {
                console.error(err);
                Swal.fire('Error', err.message || 'No se pudo leer el archivo.', 'error');
            }
        };
        reader.readAsArrayBuffer(file);
    });

    // Descargar el análisis completo: Excel con 3 hojas (Resumen, Por SKU, Competidores)
    $('btn-download-comp').addEventListener('click', () => {
        const filas = filasVisibles();
        if (!filas.length) { Swal.fire({ title: 'Sin datos', text: 'No hay filas para exportar.', icon: 'warning' }); return; }
        const XLib = window.XLSXStyle || XLSX;
        const conEstilo = !!window.XLSXStyle;
        const ESTADO = { bajar: 'Podemos bajar', no: 'No conviene bajar', ganamos: 'Ya somos más baratos', sincosto: 'Sin costo', sinprecio: 'Falta precio del competidor', sin: 'Sin competidores' };
        const COLOR = { bajar: 'C6EFCE', no: 'FFC7CE', ganamos: 'FFF2CC' };
        const MONEDA = '"$" #,##0;[Red]-"$" #,##0';
        const PCT = '0.0%;[Red]-0.0%';
        const urlMla = (mla) => 'https://articulo.mercadolibre.com.ar/MLA-' + String(mla).replace(/^MLA/i, '');
        const r0 = (n) => (n == null || isNaN(n)) ? null : Math.round(n);
        const colorFila = (ev) => (ev.margen != null && ev.margen < 0) ? COLOR.no : COLOR[ev.estado];

        // Arma una hoja a partir de columnas {titulo, ancho, fmt?, link?} y filas de valores
        function hoja(columnas, filasDatos, colores) {
            const aoa = [columnas.map(c => c.titulo), ...filasDatos.map(f => f.map(v => (v && typeof v === 'object') ? v.v : v))];
            const ws = XLib.utils.aoa_to_sheet(aoa);
            ws['!cols'] = columnas.map(c => ({ wch: c.ancho }));
            ws['!autofilter'] = { ref: XLib.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: filasDatos.length, c: columnas.length - 1 } }) };
            filasDatos.forEach((f, i) => f.forEach((v, c) => {
                const cell = ws[XLib.utils.encode_cell({ r: i + 1, c })];
                if (!cell) return;
                if (columnas[c].fmt && typeof cell.v === 'number') cell.z = columnas[c].fmt;
                if (v && typeof v === 'object' && v.link) cell.l = { Target: v.link, Tooltip: 'Abrir en Mercado Libre' };
                if (conEstilo) {
                    const s = { border: { bottom: { style: 'thin', color: { rgb: 'D9D9D9' } } }, alignment: { vertical: 'center' } };
                    if (colores && colores[i]) s.fill = { fgColor: { rgb: colores[i] } };
                    if (columnas[c].fmt) s.numFmt = columnas[c].fmt;
                    if (v && typeof v === 'object' && v.link) s.font = { color: { rgb: '0563C1' }, underline: true };
                    if (v && typeof v === 'object' && v.bold) s.font = Object.assign(s.font || {}, { bold: true });
                    cell.s = s;
                }
            }));
            if (conEstilo) columnas.forEach((c, i) => {
                const cell = ws[XLib.utils.encode_cell({ r: 0, c: i })];
                if (cell) cell.s = {
                    font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '1F3864' } },
                    alignment: { vertical: 'center', horizontal: 'center', wrapText: true },
                    border: { bottom: { style: 'medium', color: { rgb: '000000' } } }
                };
            });
            ws['!rows'] = [{ hpt: 32 }];
            return ws;
        }

        // ---- Hoja "Por SKU" ----
        const colSku = [
            { titulo: 'Estado', ancho: 20 }, { titulo: 'Lista', ancho: 7 }, { titulo: 'SKU', ancho: 16 }, { titulo: 'Producto', ancho: 42 },
            { titulo: 'Stock', ancho: 7 }, { titulo: 'Vendidos 90 días', ancho: 9 }, { titulo: 'Costo c/IVA', ancho: 13, fmt: MONEDA },
            { titulo: 'Nuestro precio', ancho: 14, fmt: MONEDA }, { titulo: 'Nuestra publicación', ancho: 17 },
            { titulo: 'Comisión ML', ancho: 11, fmt: PCT }, { titulo: 'Envío por unidad', ancho: 13, fmt: MONEDA },
            { titulo: 'Recibimos (neto)', ancho: 14, fmt: MONEDA }, { titulo: 'Ganancia actual', ancho: 14, fmt: MONEDA },
            { titulo: 'Ganancia actual %', ancho: 11, fmt: PCT },
            { titulo: 'Competidores', ancho: 8 }, { titulo: 'Nuestra posición', ancho: 11 },
            { titulo: 'Competidor más barato', ancho: 24 }, { titulo: 'Su precio', ancho: 13, fmt: MONEDA },
            { titulo: 'Diferencia vs. él', ancho: 13, fmt: MONEDA }, { titulo: 'Diferencia %', ancho: 10, fmt: PCT },
            { titulo: 'Precio sugerido', ancho: 14, fmt: MONEDA }, { titulo: 'Neto con precio sugerido', ancho: 14, fmt: MONEDA },
            { titulo: 'Ganancia con precio sugerido', ancho: 14, fmt: MONEDA },
            { titulo: 'Mínimo sin perder', ancho: 14, fmt: MONEDA },
            { titulo: 'Para ganar el catálogo', ancho: 14, fmt: MONEDA },
            { titulo: 'Si pierde: qué hacer', ancho: 24 }, { titulo: 'Detalle', ancho: 70 },
            { titulo: 'Origen comisión', ancho: 34 }, { titulo: 'Origen envío', ancho: 34 }
        ];
        const datosSku = filas.map(({ it, ev }) => {
            const conPrecio = ev.comps.filter(c => c.precio > 0);
            const posicion = conPrecio.length ? `${conPrecio.filter(c => c.precio < it.precio).length + 1} de ${conPrecio.length + 1}` : '';
            const baja = ev.estado === 'bajar';
            return [
                { v: ESTADO[ev.estado] || '', bold: true }, esLista(it.sku) ? 'Sí' : '', it.sku, it.desc, it.stock, it.ventas, r0(ev.costo),
                r0(it.precio), { v: it.mla, link: urlMla(it.mla) },
                ev.com, r0(ev.envio), r0(ev.recibimos), r0(ev.margen), ev.margenPct,
                ev.comps.length, posicion,
                ev.rival ? { v: ev.rival.vendedor || ev.rival.mla || 'Ver publicación', link: ev.rival.url } : '',
                ev.rival ? r0(ev.rival.precio) : null,
                ev.rival ? r0(it.precio - ev.rival.precio) : null,
                ev.rival ? (it.precio - ev.rival.precio) / ev.rival.precio : null,
                baja ? r0(ev.objetivo) : null, baja ? r0(ev.recibObjetivo) : null, baja ? r0(ev.margenObjetivo) : null,
                r0(ev.piso), it.ganaCatalogo && !it.ganaCatalogo.gana ? r0(it.ganaCatalogo.para) : null, ...((c) => c ? [c.titulo, c.texto] : ['', ''])(it.costoIva != null && casoDificil(datosPrecio(it, ev))), it.comFuente, it.envioFuente
            ];
        });
        const wsSku = hoja(colSku, datosSku, filas.map(({ ev }) => colorFila(ev)));

        // ---- Hoja "Competidores" (un renglón por competidor) ----
        const colComp = [
            { titulo: 'SKU', ancho: 16 }, { titulo: 'Producto', ancho: 40 }, { titulo: 'Nuestro precio', ancho: 14, fmt: MONEDA },
            { titulo: 'Vendedor', ancho: 26 }, { titulo: 'Publicación', ancho: 17 }, { titulo: 'Su precio', ancho: 13, fmt: MONEDA },
            { titulo: 'Diferencia (nosotros − él)', ancho: 15, fmt: MONEDA }, { titulo: 'Diferencia %', ancho: 11, fmt: PCT },
            { titulo: '¿Más barato que nosotros?', ancho: 13 }, { titulo: 'Full', ancho: 6 },
            { titulo: 'Cómo se cargó', ancho: 14 }, { titulo: 'Fecha del precio', ancho: 13 }
        ];
        const datosComp = [], coloresComp = [];
        filas.forEach(({ it, ev }) => {
            ev.comps.slice().sort((a, b) => (a.precio || Infinity) - (b.precio || Infinity)).forEach(c => {
                const dif = c.precio > 0 ? it.precio - c.precio : null;
                datosComp.push([
                    it.sku, it.desc, r0(it.precio), c.vendedor || '', { v: c.mla || 'Link', link: c.url },
                    c.precio > 0 ? r0(c.precio) : null, r0(dif), dif != null ? dif / c.precio : null,
                    dif == null ? '' : dif > 0 ? 'Sí' : 'No', c.full ? 'Sí' : '',
                    c.auto ? 'Automático' : 'Manual', c.fecha || ''
                ]);
                coloresComp.push(dif != null && dif > 0 ? 'FCE4D6' : null);
            });
        });
        const wsComp = hoja(colComp, datosComp, coloresComp);

        // ---- Hoja "Resumen" ----
        const contar = (e) => filas.filter(f => f.ev.estado === e).length;
        const bajar = filas.filter(f => f.ev.estado === 'bajar');
        const resumen = [
            [`Competencia en Mercado Libre · cuenta ${CUENTA.varias() ? CUENTA.nombre() : `${CUENTAS[cuenta].nombre.toLowerCase()} (${CUENTAS[cuenta].detalle})`}`],
            [`Generado el ${new Date().toLocaleString('es-AR')}`],
            [`Filtro aplicado: ${selVista.options[selVista.selectedIndex].text}${selTipo.value ? ` · ${selTipo.options[selTipo.selectedIndex].text}` : ''}${chkSoloStock.checked ? ' · solo con stock' : ''}${inBuscar.value.trim() ? ` · búsqueda "${inBuscar.value.trim()}"` : ''}`],
            [],
            ['Indicador', 'Cantidad'],
            ['SKU analizados', filas.length],
            ['SKU con competidores', filas.filter(f => f.ev.comps.length).length],
            ['Competidores en total', datosComp.length],
            ['Nos ganan y PODEMOS bajar', bajar.length],
            ['Nos ganan y NO conviene bajar', contar('no')],
            ['Ya somos los más baratos', contar('ganamos')],
            ['Hoy vendemos debajo del costo', filas.filter(f => f.ev.margen != null && f.ev.margen < 0).length],
            ['Sin competidores cargados', contar('sin')],
            [],
            ['Cómo se calcula'],
            ['Recibimos = precio × (1 − comisión ML) − envío por unidad. Comisión y envío reales de nuestras ventas; si no hubo ventas, aproximados por medida/rodado.'],
            ['"Podemos bajar": poniéndonos $1.000 debajo del competidor más barato, lo que recibimos sigue siendo mayor que el costo c/IVA.'],
            ['Colores: verde = podemos bajar · rojo = no conviene / debajo del costo · amarillo = ya somos los más baratos.']
        ];
        const wsRes = XLib.utils.aoa_to_sheet(resumen);
        wsRes['!cols'] = [{ wch: 36 }, { wch: 12 }];
        wsRes['!merges'] = [0, 1, 2, 14, 15, 16, 17].map(r => ({ s: { r, c: 0 }, e: { r, c: 5 } }));
        if (conEstilo) {
            const set = (r, c, s) => { const a = XLib.utils.encode_cell({ r, c }); if (wsRes[a]) wsRes[a].s = s; };
            set(0, 0, { font: { bold: true, sz: 16, color: { rgb: '1F3864' } } });
            set(1, 0, { font: { italic: true, color: { rgb: '595959' } } });
            set(2, 0, { font: { italic: true, color: { rgb: '595959' } } });
            [0, 1].forEach(c => set(4, c, { font: { bold: true, color: { rgb: 'FFFFFF' } }, fill: { fgColor: { rgb: '1F3864' } } }));
            set(8, 0, { font: { bold: true }, fill: { fgColor: { rgb: COLOR.bajar } } }); set(8, 1, { font: { bold: true }, fill: { fgColor: { rgb: COLOR.bajar } } });
            set(9, 0, { fill: { fgColor: { rgb: COLOR.no } } }); set(9, 1, { fill: { fgColor: { rgb: COLOR.no } } });
            set(10, 0, { fill: { fgColor: { rgb: COLOR.ganamos } } }); set(10, 1, { fill: { fgColor: { rgb: COLOR.ganamos } } });
            set(14, 0, { font: { bold: true, color: { rgb: '1F3864' } } });
        }

        const wb = XLib.utils.book_new();
        XLib.utils.book_append_sheet(wb, wsRes, 'Resumen');
        XLib.utils.book_append_sheet(wb, wsSku, 'Por SKU');
        XLib.utils.book_append_sheet(wb, wsComp, 'Competidores');
        XLib.writeFile(wb, `Competencia_ML_${CUENTA.varias() ? CUENTA.archivo() : cuenta === 'principal' ? '' : 'secundaria_'}${hoy()}.xlsx`);
    });
    // ---------- arranque ----------
    // Con archivos guardados se arma la tabla sola; si ML está conectado y pasó un día
    // desde la última actualización, los precios de la competencia se actualizan solos.
    async function cargarApp() {
        try {
            const r = await fetch('/api/ml/sinventas?ver=competencia', { credentials: 'same-origin', cache: 'no-store' });
            const d = r.ok && (r.headers.get('content-type') || '').includes('json') ? await r.json() : null;
            if (!d || !d.activa || !(d.skus || []).length) return false;
            deApp = d; rivalesApp = new Map(d.skus.map(s => [s.sku, s]));
            d.skus.forEach(s => { if (s.catalogo) catalogos[s.sku] = s.catalogo; });
            return true;
        } catch (e) { return false; }
    }
    // Lo que necesita precios_hoy.js de cada SKU para decidir qué conviene hacer
    function datosPrecio(it, ev) {
        const r = ev.rival, v = (listas[cuentaDatos(it)] || {})[it.sku];
        return {
            sku: it.sku, desc: it.desc, mla: it.mla, esKit: it.esKit, stock: it.stock, ventas: it.ventas, precio: it.precio, margen: ev.margen, minimo: ev.piso, costo: ev.costo, neto: 1 - ev.com - ev.imp,
            // Un competidor cargado a mano hace más de una semana no alcanza para avisar
            rival: r && (r.deMl || (diasDesde(r.fecha) ?? 99) <= DIAS_MANUAL) ? { precio: r.precio, vendidas: r.vendidas || 0, gana: !!r.gana, manual: !r.deMl } : null,
            comparados: ev.comps.filter(c => c.precio > 0 && !c.viejo).length, hasta: ev.podriaSubir || null,
            bajarA: ev.estado === 'bajar' ? ev.objetivo : null, quedaria: ev.margenObjetivo, ganaCatalogo: !!(it.ganaCatalogo && it.ganaCatalogo.gana),
            visto: !!v && v.precio === Math.round(it.precio)   // si el precio cambió, vuelve a avisar
        };
    }
    // Sin las dos cuentas conectadas, los datos automáticos son los de la principal aunque se esté mirando el Excel de la otra
    const cuentaDatos = (it) => it.costoIva !== undefined ? 'principal' : cuenta;
    // Aviso de Inicio (precios_hoy.js), con los datos automáticos de la cuenta elegida en el menú
    function avisarPrecios() {
        const caja = $('ini-precios');
        if (!deApp || !deApp.competencia) { caja.hidden = true; return; }
        avisarEnMenu('competencia', pintarPreciosHoy(caja, itemsDeApp().map(it => datosPrecio(it, evaluar(it))), fmtFechaHora(deApp.competencia)));
    }
    $('ini-precios').addEventListener('click', (e) => {
        const b = e.target.closest('button[data-sku], button[data-ver]');
        if (!b) return;
        if (cuenta !== 'principal') setCuenta('principal');
        inBuscar.value = b.dataset.sku || ''; selTipo.value = ''; selVista.value = b.dataset.ver || 'todos'; selOrden.value = 'prioridad';
        if (items.length) render();
        irASeccion('competencia');
        resultsPanel.scrollIntoView();
    });
    function mostrar() {
        // La del menú manda. Si es la otra y sus publicaciones no traen SKU, queda el camino del Excel (empareja por el título)
        if (CUENTA.varias()) { const va = deApp || CUENTA.esPrincipal() ? 'principal' : 'secundaria'; if (va !== cuenta) { cuenta = va; actualizarPubs(); cargarUltima(); } }
        avisarPrecios();
        pintarCuenta();
        if (automatico() || (pubs && costos)) {
            construir();
            render();
            resultsPanel.classList.remove('hidden');
        }
        pintarCambios();
        pintarEstadoMl(estadoMl);
    }
    restaurarDatos();
    // Al volver a entrar a la sección se leen de nuevo, por si cambió un costo o corrió la revisión
    let leidoApp = 0;
    document.addEventListener('seccion', async () => {
        const enInicio = $('tab-inicio').classList.contains('active');
        if (enInicio && leidoApp) avisarPrecios();   // por si se marcó alguna como lista
        if (!(enInicio || $('tab-competencia').classList.contains('active')) || Date.now() - leidoApp < 60000 || !leidoApp) return;
        leidoApp = Date.now();
        if (await cargarApp()) mostrar();
    });
    // Se usan funciones de publicidad.js, que se carga después que este archivo
    const paginaLista = document.readyState === 'loading' ? new Promise(r => document.addEventListener('DOMContentLoaded', r, { once: true })) : null;
    Promise.all([cargarApp(), paginaLista, CUENTA.cargada]).then(() => { cargandoApp = false; leidoApp = Date.now(); mostrar(); return consultarEstadoMl(); }).then(() => {
        if (mlConectado) pintarBloqueoMl();
        if (!automatico() && mlConectado && items.length && tocaActualizar() && (hayExtension() || !bloqueoReciente())) buscarCompetidoresMl({ automatica: true });
    });
})();
