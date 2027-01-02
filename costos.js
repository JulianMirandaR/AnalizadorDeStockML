// Pantalla "Costos": se suben los Excel de los proveedores y se cruzan con las publicaciones. No modifica nada en ML.
(function () {
    // ---------- lectura de los Excel: [código, precio de lista, marca, descripción] ----------
    const txt = (x) => String(x == null ? '' : x).trim();
    const norma = (x) => txt(x).toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ');
    const num = (x) => typeof x === 'number' ? x : parseFloat(txt(x).replace(/[^\d.,-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0;
    const FORMATOS = [
        { id: 'stock', necesita: ['SKU', 'COSTO S/IVA'], fila: (v) => [[v('SKU'), num(v('COSTO S/IVA')), '', v('DESCRIPCION')]] },
        { id: 'etman', necesita: ['COD ETMAN', 'PRECIO ETMAN', 'MARCA'], fila: (v) => [[v('COD ETMAN'), num(v('PRECIO ETMAN')), v('MARCA'), v('PRODUCTO')]] },
        { id: 'asicha', necesita: ['CODIGO', 'DESCRIPCION', /^COSTO FINAL C(ON |\/)IVA$/], fila: (v) => {
            // El SKU que se usa en ML está entre paréntesis al final de la descripción; si no, vale el código
            const d = txt(v('DESCRIPCION')), costo = num(v(/^COSTO FINAL C(ON |\/)IVA$/)), m = d.match(/\(([A-Z]{1,4}\d+\.\w+)\)\s*$/i);
            return [[v('CODIGO'), costo, 'ASICHA', d], ...(m ? [[m[1], costo, 'ASICHA', d]] : [])];
        } }
    ];
    // hojas: [{ nombre, filas }]. Devuelve { id, filas } o null si no es un formato conocido
    function interpretar(hojas) {
        let id = null; const filas = [];
        for (const h of hojas) {
            for (let i = 0; i < Math.min(h.filas.length, 15); i++) {
                const cab = (h.filas[i] || []).map(norma), pos = (c) => cab.findIndex(x => c instanceof RegExp ? c.test(x) : x === c);
                const f = FORMATOS.find(x => (!id || x.id === id) && x.necesita.every(c => pos(c) !== -1));
                if (!f) continue;
                id = f.id;
                h.filas.slice(i + 1).forEach(r => { if (r) f.fila((c) => r[pos(c)]).forEach(x => { x[0] = txt(x[0]); x[2] = txt(x[2]); x[3] = txt(x[3]); if (x[0] && x[1] > 0) filas.push(x); }); });
                break;
            }
        }
        return id && filas.length ? { id, filas } : null;
    }
    if (typeof module !== 'undefined' && module.exports) { module.exports = { interpretar }; return; }

    // ---------- pantalla ----------
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const n = (x) => Number(x || 0).toLocaleString('es-AR');
    const plata = (x) => x == null ? '—' : (x < 0 ? '−' : '') + '$ ' + Math.abs(Math.round(x)).toLocaleString('es-AR');
    const POR_PAGINA = 100;
    const GRUPOS = {
        otro: ['SKU de otro producto', 'El título y tu lista no coinciden'],
        pierde: ['Pierde plata', 'No cubre el costo y los cargos'],
        poco: ['Gana poco', 'Queda menos del 10% del precio'],
        dudoso: ['Para revisar', 'El costo puede estar mal: confirmalo'],
        bien: ['Gana bien', 'Queda 10% del precio o más'],
        medir: ['Falta medir', 'Se completa en la próxima revisión diaria'],
        sin: ['Sin costo', 'No está en ninguna lista']
    };
    let filas = [], listas = [], cargos = null, grupo = '', visibles = POR_PAGINA, cargada = false, cuenta = '', ocupado = false;
    const link = (f) => `https://articulo.mercadolibre.com.ar/${f.mla.replace(/^MLA/, 'MLA-')}`;
    const nombreProv = (id) => (listas.find(l => l.id === id) || {}).nombre || '';
    const pct = (x) => (x * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + '%';

    function filtradas(sinGrupo) {
        const q = $('co-buscar').value.trim().toLowerCase(), prov = $('co-prov').value;
        return filas.filter(f => (sinGrupo || !grupo || f.grupo === grupo) && (!prov || f.prov === prov) && (!q || `${f.sku || ''} ${f.titulo || ''} ${f.mla}`.toLowerCase().includes(q)));
    }
    const orden = Object.keys(GRUPOS);
    // Las de SKU equivocado van juntas por SKU: se arreglan todas igual
    const porSku = (a, b) => a.grupo === 'otro' ? String(a.sku).localeCompare(String(b.sku)) : 0;
    const ordenar = (l) => [...l].sort((a, b) => orden.indexOf(a.grupo) - orden.indexOf(b.grupo) || porSku(a, b) || (a.queda == null ? 0 : a.queda / a.precio) - (b.queda == null ? 0 : b.queda / b.precio));

    const textoCambio = (c) => !c ? '' : !c.suben && !c.bajan ? 'Sin cambios de precio' : [c.suben && `${n(c.suben)} subieron (${pct(c.subeMediana)} típico)`, c.bajan && `${n(c.bajan)} bajaron (${pct(c.bajaMediana)} típico)`].filter(Boolean).join(' · ');
    function pintarListas() {
        $('co-listas').innerHTML = listas.map(l => {
            const dias = l.subida ? Math.floor((Date.now() - new Date(l.subida)) / 864e5) : null;
            return `<div class="co-lista"><h3>${esc(l.nombre)}</h3>${l.subida
                ? `<b>${n(l.usadas)} <span>publicaciones con costo</span></b><small${dias > 30 ? ' class="co-vieja"' : ''}>Actualizada ${dias < 1 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`} · ${n(l.productos)} códigos</small><small>${esc(textoCambio(l.cambio))}</small>`
                : '<small>Todavía no subiste esta lista</small>'}${l.conReglas ? `<button type="button" class="sv-boton" data-reglas="${esc(l.id)}">${l.reglas ? 'Ver descuentos' : 'Cargar descuentos'}</button>` : ''}</div>`;
        }).join('');
    }
    const detalleCargos = (f) => [f.comision != null && `Comisión ${pct(f.comision)}`, f.cuotas > 0 && `Cuotas ${pct(f.cuotas)}`, f.envio > 0 && `Envío ${plata(f.envio)}`].filter(Boolean).map(t => `<small>${esc(t)}</small>`).join('');
    function pintar() {
        $('co-cargos').innerHTML = `Además de la comisión, las cuotas y el envío de cada publicación, se descuenta ${esc(pct(cargos.impuestos))} de impuestos retenidos y ${esc(pct(cargos.cupones))} de cupones. <button type="button">Cambiar</button>`;
        const base = filtradas(true), c = {};
        base.forEach(f => { c[f.grupo] = (c[f.grupo] || 0) + 1; });
        if (grupo && !c[grupo]) grupo = '';
        $('co-grupos').innerHTML = [['', 'Todas', 'Publicaciones activas', base.length], ...orden.filter(k => c[k]).map(k => [k, ...GRUPOS[k], c[k]])]
            .map(([k, t, s, x]) => `<button type="button" data-grupo="${k}" aria-pressed="${k === grupo}"><span>${esc(t)}</span><b>${n(x)}</b><small>${esc(s)}</small></button>`).join('');
        const l = ordenar(filtradas());
        $('co-ayuda').hidden = grupo !== 'otro';
        $('co-filas').innerHTML = l.slice(0, visibles).map(f => `<tr>
            <td class="sv-prod"><a href="${esc(link(f))}" target="_blank" rel="noopener">${esc(f.titulo || f.mla)}</a><small>${esc(f.sku || 'Sin SKU')} · ${esc(f.mla)}</small></td>
            <td class="co-prov">${f.falta ? `<span class="sv-tenue">${esc(f.falta)}</span>` : `${esc(nombreProv(f.prov))}<small>${esc(f.detalle)}</small>`}${f.duda ? `<small class="co-duda">${esc(f.duda)}</small>` : ''}${f.sugerido ? `<small class="co-sugerido">Código que coincide con el título: <b>${esc(f.sugerido.split('. Ojo')[0]).replace(/\$ /g, '$\u00a0')}</b></small>${f.sugerido.includes('. Ojo') ? '<small class="co-duda">Ojo: cuesta más que tu precio</small>' : ''}` : f.otro ? '<small>No encontré un código claro para este título en tus listas.</small>' : ''}${f.otro ? `<button type="button" class="co-corregir" data-mismo="${esc(f.mla)}">Es el mismo producto</button>` : ''}</td>
            <td class="sv-num">${plata(f.costo)}${f.cant > 1 ? `<small>${n(f.cant)} × ${plata(f.unidad)}</small>` : ''}${f.manual ? '<small>Corregido por vos</small>' : ''}<button type="button" class="co-corregir" data-corregir="${esc(f.mla)}" aria-label="Corregir el costo de ${esc(f.titulo || f.mla)}">Corregir</button></td>
            <td class="sv-num">${plata(f.precio)}</td>
            <td class="sv-num">${plata(f.cargos)}${detalleCargos(f)}</td>
            <td class="sv-num${f.queda < 0 ? ' co-mal' : ''}">${plata(f.queda)}${f.queda == null ? '' : `<small>${pct(f.queda / f.precio)} del precio</small>${f.queda < 0 && f.minimo ? `<small>No pierde desde ${plata(f.minimo)}</small>` : ''}`}</td>
            <td class="sv-num">${n(f.stock)}</td></tr>`).join('') || '<tr><td colspan="7" class="sv-vacio">No hay publicaciones con estos filtros.</td></tr>';
        $('co-cantidad').textContent = l.length > visibles ? `Mostrando ${n(visibles)} de ${n(l.length)}` : `${n(l.length)} ${l.length === 1 ? 'publicación' : 'publicaciones'}`;
        $('co-mas').hidden = l.length <= visibles;
        $('co-excel').disabled = !l.length;
    }
    function avisar(texto, conectar) {
        $('co-contenido').hidden = true; $('co-aviso').hidden = false;
        $('co-aviso').innerHTML = `<span>${esc(texto)}</span>${conectar ? '<button type="button">Conectar Mercado Libre</button><button type="button" data-otro-navegador>Entrar con un código</button>' : ''}`;
        if (conectar) $('co-aviso').querySelector('button').addEventListener('click', () => { if (!window.open('/api/ml/login', 'ml-login', 'width=620,height=760')) location.href = '/api/ml/login'; });
    }
    async function cargar(uid, callado) {
        if (!callado) avisar('Cargando costos…');
        let r, d;
        try {
            r = await fetch('/api/ml/listas' + (uid ? '?cuenta=' + encodeURIComponent(uid) : ''), { credentials: 'same-origin', cache: 'no-store' });
            d = await r.json();
        } catch (e) { cargada = false; return avisar('No se pudieron cargar los costos. Revisá la conexión y volvé a entrar a esta sección.'); }
        if (r.status === 401) { cargada = false; return avisar('Conectá Mercado Libre para ver los costos.', true); }
        if (!r.ok) { cargada = false; return avisar(d.error || 'No se pudieron cargar los costos.'); }
        if (!d.activa) return avisar('La actualización diaria todavía no está activada.');
        filas = d.filas.map(v => Object.fromEntries(d.campos.map((c, i) => [c, v[i]])));
        listas = d.listas; cargos = d.cargos; cuenta = d.cuenta; visibles = POR_PAGINA;
        $('co-cuenta').innerHTML = d.cuentas.map(c => `<option value="${esc(c.uid)}"${c.uid === d.cuenta ? ' selected' : ''}>${esc(c.nick || c.uid)}</option>`).join('');
        $('co-cuenta-campo').hidden = d.cuentas.length < 2;
        const prov = $('co-prov').value;
        $('co-prov').innerHTML = '<option value="">Todos</option>' + listas.map(l => `<option value="${esc(l.id)}"${l.id === prov ? ' selected' : ''}>${esc(l.nombre)}</option>`).join('');
        $('co-resultado').hidden = !listas.some(l => l.subida);
        $('co-aviso').hidden = true; $('co-contenido').hidden = false;
        pintarListas(); pintar();
    }

    // ---------- subida ----------
    async function enviar(datos) {
        // Comprimido: la lista más grande pesa varios MB y el servidor acepta hasta 4,5
        const cuerpo = await new Response(new Blob([JSON.stringify(datos)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
        const r = await fetch('/api/ml/listas', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream' }, body: cuerpo });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'No se pudo guardar. Probá de nuevo.');
        return d;
    }
    const leer = async (archivo) => {
        const wb = (window.__XLSX_READ__ || XLSX).read(new Uint8Array(await archivo.arrayBuffer()), { type: 'array' });
        return interpretar(wb.SheetNames.map(s => ({ nombre: s, filas: XLSX.utils.sheet_to_json(wb.Sheets[s], { header: 1, defval: '' }) })));
    };
    async function subir(archivos) {
        if (ocupado || !archivos.length) return;
        ocupado = true; $('co-elegir').disabled = true;
        const lineas = [], decir = (extra) => { $('co-progreso').innerHTML = [...lineas, ...(extra ? [extra] : [])].map(t => `<li>${esc(t)}</li>`).join(''); };
        for (const a of archivos) {
            decir(`Leyendo ${a.name}…`);
            await new Promise(r => setTimeout(r, 30));
            try {
                const l = await leer(a);
                if (!l) { lineas.push(`${a.name}: no reconozco este formato. No se cambió nada.`); continue; }
                decir(`Guardando ${a.name}…`);
                let d = await enviar({ proveedor: l.id, archivo: a.name, filas: l.filas });
                if (d.confirmar) {
                    const ok = await Swal.fire({ title: '¿Es el archivo correcto?', text: d.confirmar, icon: 'warning', showCancelButton: true, confirmButtonText: 'Sí, reemplazar', cancelButtonText: 'Cancelar' });
                    if (!ok.isConfirmed) { lineas.push(`${a.name}: cancelado. Quedan los costos anteriores.`); continue; }
                    d = await enviar({ proveedor: l.id, archivo: a.name, filas: l.filas, confirmar: true });
                }
                lineas.push(`${nombreProv(l.id)}: ${n(d.guardada)} códigos actualizados. ${textoCambio(d.cambio)}`);
            } catch (e) { lineas.push(`${a.name}: ${e.message}`); }
        }
        decir('Actualizando la lista…');
        await cargar(cuenta, true);
        decir(); ocupado = false; $('co-elegir').disabled = false; $('co-archivos').value = '';
        const falta = listas.find(l => l.conReglas && l.subida && !l.reglas);
        if (falta) editarReglas(falta.id);
    }

    // ---------- descuentos ----------
    const aNumero = (s) => Number(String(s).trim().replace(',', '.'));
    async function editarReglas(id) {
        const l = listas.find(x => x.id === id), r = l.reglas || { factores: [], extra: 1, marcas: [] }, ver = (x) => String(x).replace('.', ',');
        const campo = (i, t, v, ej) => `<label for="${i}">${t}</label><input id="${i}" class="swal2-input" value="${esc(v)}" placeholder="${esc(ej)}" autocomplete="off">`;
        const s = await Swal.fire({
            title: `Descuentos de ${l.nombre}`, customClass: { popup: 'co-reglas' }, showCancelButton: true, confirmButtonText: 'Guardar', cancelButtonText: 'Cancelar', focusConfirm: false,
            html: `<p>El precio de lista se multiplica por estos números y después se suma el 21% de IVA.</p>${campo('co-r-fac', 'Multiplicadores, separados por *', r.factores.map(ver).join(' * '), '0,9 * 0,95')}${campo('co-r-ext', 'Multiplicador extra para algunas marcas', r.marcas.length ? ver(r.extra) : '', '0,95')}${campo('co-r-mar', 'Marcas con el extra, separadas por coma', r.marcas.join(', '), 'Marca A, Marca B')}`,
            preConfirm: async () => {
                const factores = $('co-r-fac').value.split(/[*×x]/i).filter(t => t.trim()).map(aNumero), marcas = $('co-r-mar').value.split(',').map(t => t.trim()).filter(Boolean);
                const extra = $('co-r-ext').value.trim() ? aNumero($('co-r-ext').value) : 1;
                if (!factores.length || ![...factores, extra].every(x => x > 0 && x <= 2)) return Swal.showValidationMessage('Escribí números como 0,9 * 0,95');
                if ((extra !== 1) !== (marcas.length > 0)) return Swal.showValidationMessage('Completá el multiplicador extra y sus marcas, o dejá los dos vacíos');
                try { return await enviar({ proveedor: id, reglas: { factores, extra, marcas } }); } catch (e) { Swal.showValidationMessage(e.message); }
            }
        });
        if (s.isConfirmed) await cargar(cuenta, true);
    }

    async function editarCargos() {
        const ver = (x) => String(Math.round(x * 1e4) / 100).replace('.', ',');
        const s = await Swal.fire({
            title: 'Otros descuentos de cada venta', customClass: { popup: 'co-reglas' }, showCancelButton: true, confirmButtonText: 'Guardar', cancelButtonText: 'Cancelar', focusConfirm: false,
            html: `<p>Son porcentajes del precio y se aplican a todas las publicaciones.</p><label for="co-c-imp">Impuestos retenidos (%)</label><input id="co-c-imp" class="swal2-input" inputmode="decimal" value="${ver(cargos.impuestos)}"><label for="co-c-cup">Cupones que pagás vos, en promedio (%)</label><input id="co-c-cup" class="swal2-input" inputmode="decimal" value="${ver(cargos.cupones)}">`,
            preConfirm: async () => {
                const [impuestos, cupones] = ['co-c-imp', 'co-c-cup'].map(i => $(i).value.trim() ? Math.round(aNumero($(i).value) * 100) / 1e4 : 0);
                if (![impuestos, cupones].every(x => x >= 0 && x <= 0.5)) return Swal.showValidationMessage('Escribí porcentajes entre 0 y 50, por ejemplo 3,1');
                try { return await enviar({ cargos: { impuestos, cupones } }); } catch (e) { Swal.showValidationMessage(e.message); }
            }
        });
        if (s.isConfirmed) await cargar(cuenta, true);
    }

    async function corregir(mla) {
        const f = filas.find(x => x.mla === mla); if (!f) return;
        const s = await Swal.fire({
            title: 'Corregir el costo', customClass: { popup: 'co-reglas' }, showCancelButton: true, confirmButtonText: 'Guardar', cancelButtonText: 'Cancelar', focusConfirm: false,
            showDenyButton: !!f.manual, denyButtonText: 'Quitar corrección',
            html: `<p>${esc(f.titulo || f.mla)}</p>${f.duda ? `<p class="co-duda">${esc(f.duda)}</p>` : ''}<label for="co-x-cant">¿Cuántas unidades trae la publicación?</label><input id="co-x-cant" class="swal2-input" inputmode="numeric" value="${n(f.cant || 1)}" autocomplete="off">
                <label for="co-x-uni">Costo de cada una, con IVA</label><input id="co-x-uni" class="swal2-input" inputmode="decimal" placeholder="${f.unidad ? 'Vacío: usa la lista (' + esc(plata(f.unidad)) + ')' : 'Por ejemplo 45000'}" autocomplete="off"><p>Si escribís el costo, queda fijo aunque subas listas nuevas. Si lo dejás vacío, sigue a la lista.</p>`,
            preConfirm: async () => {
                const cant = Number($('co-x-cant').value.trim()), t = $('co-x-uni').value.trim(), unidad = t ? Number(t.replace(/[$\s]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) : null;
                if (!Number.isInteger(cant) || cant < 1 || cant > 100) return Swal.showValidationMessage('Escribí cuántas unidades trae, por ejemplo 2');
                if (t && !(unidad > 0)) return Swal.showValidationMessage('Escribí el costo solo con números, por ejemplo 45000');
                if (!t && f.falta) return Swal.showValidationMessage('No está en ninguna lista: escribí el costo');
                try { return await enviar({ correccion: { mla, cant, unidad } }); } catch (e) { Swal.showValidationMessage(e.message); }
            },
            preDeny: async () => { try { return await enviar({ correccion: { mla, borrar: true } }); } catch (e) { Swal.showValidationMessage(e.message); return false; } }
        });
        if (s.isConfirmed || s.isDenied) { const v = visibles; await cargar(cuenta, true); visibles = v; pintar(); }
    }

    // La persona confirma que el SKU está bien: se guarda y no se vuelve a marcar
    async function confirmarMismo(b) {
        const f = filas.find(x => x.mla === b.dataset.mismo); if (!f) return;
        b.disabled = true; b.textContent = 'Guardando…';
        try { await enviar({ correccion: { mla: f.mla, cant: f.cant || 1, unidad: null } }); } catch (e) { b.disabled = false; b.textContent = 'No se guardó. Probar de nuevo'; return; }
        const v = visibles; await cargar(cuenta, true); visibles = v; pintar();
    }

    function excel() {
        const ws = XLSX.utils.json_to_sheet(ordenar(filtradas()).map(f => ({
            SKU: f.sku || '', Publicación: f.mla, Título: f.titulo, Estado: GRUPOS[f.grupo][0], Proveedor: f.falta || nombreProv(f.prov), 'Producto del proveedor': f.detalle || '',
            'A revisar': f.duda || '', 'Código que coincide con el título': f.sugerido || '', 'Costo unitario c/IVA': f.unidad ?? '', Cantidad: f.cant ?? '', 'Costo total c/IVA': f.costo ?? '', 'Precio ML': f.precio ?? '', 'Comisión %': f.comision == null ? '' : +(f.comision * 100).toFixed(2), 'Cuotas %': f.cuotas == null ? '' : +(f.cuotas * 100).toFixed(2), Envío: f.envio ?? '', 'Total de cargos': f.cargos ?? '', 'Te queda': f.queda ?? '', '% del precio': f.queda == null ? '' : +(f.queda / f.precio * 100).toFixed(1), 'Precio para no perder': f.minimo ?? '', Stock: f.stock, Link: link(f)
        })));
        ws['!cols'] = [20, 16, 55, 22, 20, 45, 45, 45, 18, 10, 18, 14, 12, 10, 12, 14, 14, 12, 20, 8, 55].map(wch => ({ wch }));
        const wb = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(wb, ws, 'Costos');
        XLSX.writeFile(wb, `Costos_ML_${new Date().toLocaleDateString('sv-SE')}.xlsx`);
    }

    const refiltrar = () => { visibles = POR_PAGINA; pintar(); };
    let demora;
    $('co-buscar').addEventListener('input', () => { clearTimeout(demora); demora = setTimeout(refiltrar, 200); });
    $('co-prov').addEventListener('change', refiltrar);
    $('co-cuenta').addEventListener('change', (e) => cargar(e.target.value));
    $('co-grupos').addEventListener('click', (e) => {
        const b = e.target.closest('button'); if (!b) return;
        grupo = b.dataset.grupo; refiltrar();
        const nuevo = $('co-grupos').querySelector('[aria-pressed="true"]'); if (nuevo) nuevo.focus();
    });
    $('co-listas').addEventListener('click', (e) => { const b = e.target.closest('[data-reglas]'); if (b) editarReglas(b.dataset.reglas); });
    $('co-cargos').addEventListener('click', (e) => { if (e.target.closest('button')) editarCargos(); });
    $('co-filas').addEventListener('click', (e) => { const b = e.target.closest('[data-corregir]'); if (b) corregir(b.dataset.corregir); const m = e.target.closest('[data-mismo]'); if (m) confirmarMismo(m); });
    $('co-mas').addEventListener('click', () => { visibles += POR_PAGINA; pintar(); });
    $('co-excel').addEventListener('click', excel);
    $('co-elegir').addEventListener('click', () => $('co-archivos').click());
    $('co-archivos').addEventListener('change', (e) => subir([...e.target.files]));
    const zona = $('co-zona');
    ['dragenter', 'dragover'].forEach(t => zona.addEventListener(t, (e) => { e.preventDefault(); zona.classList.add('encima'); }));
    ['dragleave', 'drop'].forEach(t => zona.addEventListener(t, (e) => { e.preventDefault(); zona.classList.remove('encima'); }));
    zona.addEventListener('drop', (e) => subir([...e.dataTransfer.files]));
    const alEntrar = () => { if (!cargada && $('tab-costos').classList.contains('active')) { cargada = true; cargar(); } };
    document.addEventListener('seccion', alEntrar);
    window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.tipo === 'ml-login' && e.data.ok) { cargada = false; alEntrar(); } });
    alEntrar();
})();
