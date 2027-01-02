// Pantalla "Preguntas": las que están sin responder en Mercado Libre, con una respuesta sugerida por Claude. Se consultan solas
// mientras la página está abierta, en cualquier sección, y suena un aviso cuando entra una nueva. Envía solo con el botón.
(function () {
    const $ = (id) => document.getElementById(id), CADA = 20000, MAX = 2000;
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const leer = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const guardar = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* sin permiso: dura hasta recargar */ } };
    const titulo = document.title, tarjetas = new Map();
    let sugerencias = {}, ia = false, conocidas = null, completo = false, pidiendo = false, parado = false, avisos = leer('preguntas.avisos') !== 'no', audio = null, sinVer = 0;

    const hace = (f) => {
        const m = Math.max(0, Math.round((Date.now() - new Date(f)) / 60000));
        return m < 1 ? 'Recién' : m < 60 ? `Hace ${m} min` : m < 1440 ? `Hace ${Math.floor(m / 60)} h` : `Hace ${Math.floor(m / 1440)} ${m < 2880 ? 'día' : 'días'}`;
    };
    async function api(datos) {
        const r = await fetch('/api/ml/sinventas?ver=preguntas', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos) });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || 'No se pudo completar. Probá de nuevo.');
        return d;
    }

    // ---------- aviso con sonido ----------
    // El navegador no deja sonar a una página hasta que se la toca una vez
    function despertar() {
        const A = window.AudioContext || window.webkitAudioContext; if (!A) return Promise.resolve();
        if (!audio) { audio = new A(); audio.addEventListener('statechange', pintarAvisos); }
        return (audio.state === 'running' ? Promise.resolve() : audio.resume().catch(() => {})).then(pintarAvisos);
    }
    function sonar() {
        if (!audio || audio.state !== 'running') return;
        [[880, 0], [1174.7, 0.18], [880, 0.5], [1174.7, 0.68]].forEach(([hz, t]) => {
            const o = audio.createOscillator(), g = audio.createGain(), a = audio.currentTime + t;
            o.frequency.value = hz; g.gain.setValueAtTime(0.0001, a); g.gain.exponentialRampToValueAtTime(0.35, a + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, a + 0.45);
            o.connect(g).connect(audio.destination); o.start(a); o.stop(a + 0.5);
        });
    }
    function pintarAvisos() {
        const mudo = avisos && (!audio || audio.state !== 'running');
        $('pr-sonido').textContent = avisos ? 'Silenciar' : 'Activar el sonido';
        $('pr-estado-sonido').textContent = !avisos ? 'El aviso está silenciado.' : mudo ? 'Tocá cualquier parte de la página para que pueda sonar.' : 'Suena cuando entra una pregunta. Dejá esta página abierta, aunque estés en otra pestaña.';
    }
    const pintarTitulo = () => { document.title = sinVer ? `(${sinVer}) Pregunta nueva` : titulo; };
    function avisar(nuevas) {
        sinVer += nuevas.length; pintarTitulo();
        // Con la página abierta en varias pestañas suena una sola
        const ultima = Math.max(...nuevas.map(p => Number(p.id)));
        if (!avisos || Number(leer('preguntas.avisada') || 0) >= ultima) return;
        if (audio && audio.state === 'running') { guardar('preguntas.avisada', ultima); sonar(); }
        if (window.Notification && Notification.permission === 'granted' && document.hidden) {
            try {
                const n = new Notification(nuevas.length > 1 ? `${nuevas.length} preguntas nuevas` : 'Pregunta nueva', { body: nuevas[0].texto.slice(0, 140), tag: 'preguntas' });
                n.onclick = () => { window.focus(); location.hash = 'preguntas'; n.close(); };
            } catch (e) { /* algunos celulares no lo permiten */ }
        }
    }
    const visto = () => { if (!document.hidden && sinVer && $('tab-preguntas').classList.contains('active')) { sinVer = 0; pintarTitulo(); } };
    $('pr-sonido').addEventListener('click', async () => {
        avisos = !avisos; guardar('preguntas.avisos', avisos ? 'si' : 'no');
        if (avisos) { await despertar(); sonar(); if (window.Notification && Notification.permission === 'default') Notification.requestPermission().catch(() => {}); }
        pintarAvisos();
    });
    $('pr-probar').addEventListener('click', async () => {
        await despertar(); sonar();
        if (window.Notification && Notification.permission === 'default') Notification.requestPermission().catch(() => {});
    });
    ['pointerdown', 'keydown'].forEach(t => document.addEventListener(t, () => { if (!audio || audio.state !== 'running') despertar(); }));

    // ---------- tarjetas ----------
    function pintarSugerencia(t, s) {
        t.nota.hidden = false;
        t.nota.className = 'pr-nota ' + (s.confirmado ? 'bien' : 'ojo');
        const sitio = (u) => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return 'link'; } };
        t.nota.innerHTML = `<b>${s.confirmado ? 'Encontró los datos' : 'Revisala antes de enviar'}</b>${s.falta ? `<span>${esc(s.falta)}</span>` : ''}${s.motivo ? `<span>${esc(s.motivo)}</span>` : ''}${(s.fuentes || []).length ? `<span>Fuentes: ${s.fuentes.map(u => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(sitio(u))}</a>`).join(', ')}</span>` : ''}`;
        t.extra.hidden = false; t.sugerir.textContent = 'Sugerir otra';
    }
    function crear(p) {
        const el = document.createElement('article'), i = p.producto || {}; el.className = 'pr-tarjeta'; el.dataset.id = p.id;
        el.innerHTML = `<div class="pr-cab"><div><a href="${esc(/^https:\/\//.test(i.link) ? i.link : 'https://articulo.mercadolibre.com.ar/' + p.mla.replace('MLA', 'MLA-'))}" target="_blank" rel="noopener">${esc(i.titulo || p.mla)}</a>
            <small>${i.precio ? '$ ' + Math.round(i.precio).toLocaleString('es-AR') + '. ' : ''}${i.stock != null ? `Stock ${i.stock}.` : ''}${i.activa === false ? ' Publicación pausada.' : ''}</small></div><time></time></div>
            <p class="pr-texto"></p><div class="pr-nota" hidden></div>
            <label class="pr-respuesta">Tu respuesta<textarea rows="5" maxlength="${MAX}"></textarea></label>
            <label class="pr-extra" hidden>¿Querés agregar un dato para que la corrija?<input type="text" maxlength="500" placeholder="Por ejemplo: son 2026 y hay 4 iguales" autocomplete="off"></label>
            <p class="pr-error" role="alert" hidden></p>
            <div class="pr-botones"><button type="button" class="bot principal" data-enviar>Enviar a Mercado Libre</button><button type="button" class="bot" data-sugerir>Sugerir respuesta</button></div>`;
        const t = { p, el, cuando: el.querySelector('time'), nota: el.querySelector('.pr-nota'), area: el.querySelector('textarea'), extra: el.querySelector('.pr-extra'), error: el.querySelector('.pr-error'), enviar: el.querySelector('[data-enviar]'), sugerir: el.querySelector('[data-sugerir]') };
        el.querySelector('.pr-texto').textContent = p.texto;
        const error = (m) => { t.error.hidden = !m; t.error.textContent = m || ''; };
        const ocupar = (si) => { t.ocupada = si; [t.enviar, t.sugerir, t.area].forEach(b => { b.disabled = si; }); };
        t.sugerir.addEventListener('click', async () => {
            if (!ia) return error('Las sugerencias todavía no están activadas: falta cargar la clave de Claude en Vercel.');
            const habia = !!sugerencias[p.id], antes = t.sugerir.textContent, escrito = t.area.value.trim();
            if (escrito && escrito !== (sugerencias[p.id] || {}).respuesta) {
                const c = await Swal.fire({ title: '¿Reemplazar lo que escribiste?', showCancelButton: true, confirmButtonText: 'Reemplazar', cancelButtonText: 'Cancelar' }); if (!c.isConfirmed) return;
            }
            error(); ocupar(true); t.sugerir.textContent = 'Buscando los datos…';
            try {
                const s = sugerencias[p.id] = await api({ accion: 'sugerir', id: p.id, otra: habia, dato: t.extra.querySelector('input').value.trim() || undefined });
                t.area.value = s.respuesta; pintarSugerencia(t, s);
            } catch (e) { error(e.message); t.sugerir.textContent = antes; }
            ocupar(false);
        });
        t.enviar.addEventListener('click', async () => {
            const texto = t.area.value.trim();
            if (!texto) { error('Escribí la respuesta o pedí una sugerencia.'); return t.area.focus(); }
            if (/\[[^\]]+\]/.test(texto)) { error('Falta completar lo que está entre corchetes.'); return t.area.focus(); }
            error();
            const c = await Swal.fire({ title: '¿Enviar esta respuesta?', html: `<div class="pr-confirmar"><p><b>${esc(p.texto)}</b></p><p>${esc(texto)}</p></div><small>Se publica en Mercado Libre y no se puede cambiar.</small>`, showCancelButton: true, confirmButtonText: 'Enviar', cancelButtonText: 'Cancelar' });
            if (!c.isConfirmed) return;
            ocupar(true); t.enviar.textContent = 'Enviando…';
            try {
                await api({ accion: 'responder', id: p.id, texto });
                t.enviada = true; el.innerHTML = '<p class="pr-lista" role="status">Respuesta enviada.</p>';
                setTimeout(() => { el.remove(); tarjetas.delete(p.id); contar(); }, 4000); contar();
            } catch (e) { error(e.message); t.enviar.textContent = 'Enviar a Mercado Libre'; ocupar(false); }
        });
        if (sugerencias[p.id]) { t.area.value = sugerencias[p.id].respuesta; pintarSugerencia(t, sugerencias[p.id]); }
        return t;
    }
    function contar() {
        const n = [...tarjetas.values()].filter(t => !t.enviada).length;
        avisarEnMenu('preguntas', n);   // app.js
        $('pr-vacio').hidden = tarjetas.size > 0;
    }
    function mostrar(d) {
        const ids = new Set(d.preguntas.map(p => p.id));
        // Las que se respondieron desde otro lado se van; si se estaba escribiendo ahí, se avisa y queda el texto
        tarjetas.forEach((t, id) => {
            if (ids.has(id) || t.enviada || t.ocupada) return;
            if (t.area.value.trim() && !t.cerrada && t.area === document.activeElement) { t.cerrada = true; t.enviar.disabled = t.sugerir.disabled = true; t.error.hidden = false; t.error.textContent = 'Esta pregunta ya se respondió desde otro lado.'; return; }
            if (t.area !== document.activeElement) { t.el.remove(); tarjetas.delete(id); }
        });
        d.preguntas.forEach((p, i) => {
            let t = tarjetas.get(p.id);
            if (!t) { t = crear(p); tarjetas.set(p.id, t); const sig = d.preguntas.slice(i + 1).map(x => tarjetas.get(x.id)).find(Boolean); $('pr-lista').insertBefore(t.el, sig ? sig.el : null); }
            if (!t.enviada) t.cuando.textContent = hace(p.fecha);
        });
        $('pr-activar').hidden = ia;
        $('pr-leido').textContent = `${d.total > d.preguntas.length ? `Se muestran las ${d.preguntas.length} más nuevas de ${d.total}. ` : ''}Actualizado a las ${new Date().toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false })}.`;
        contar();
    }
    function problema(texto, conectar) {
        $('pr-aviso').hidden = !texto; if (!texto) return;
        $('pr-aviso').innerHTML = `<span>${esc(texto)}</span>${conectar ? '<button type="button">Conectar Mercado Libre</button><button type="button" data-otro-navegador>Entrar con un código</button>' : ''}`;
        if (conectar) $('pr-aviso').querySelector('button').addEventListener('click', () => { if (!window.open('/api/ml/login', 'ml-login', 'width=620,height=760')) location.href = '/api/ml/login'; });
    }
    async function consultar() {
        if (pidiendo || parado) return;
        pidiendo = true;
        try {
            const todo = !completo && $('tab-preguntas').classList.contains('active');   // lo guardado en la base se pide una vez
            const r = await fetch('/api/ml/sinventas?ver=preguntas' + (todo ? '&todo=1' : ''), { credentials: 'same-origin', cache: 'no-store' }), d = await r.json();
            if (r.status === 401) { parado = true; $('pr-contenido').hidden = true; return problema('Conectá Mercado Libre para ver las preguntas.', true); }
            if (!r.ok) { if (d.permiso) { parado = true; $('pr-contenido').hidden = true; } return problema(d.error || 'No se pudieron leer las preguntas.'); }
            if (d.activa === false) { parado = true; return problema('La conexión con la base todavía no está activada.'); }
            problema(''); $('pr-contenido').hidden = false; ia = d.ia;
            if (todo) {
                completo = true; sugerencias = { ...d.sugerencias, ...sugerencias }; $('pr-datos').value = d.datos;
                tarjetas.forEach((t, id) => { const s = sugerencias[id]; if (s && !t.area.value && !t.enviada) { t.area.value = s.respuesta; pintarSugerencia(t, s); } });
            }
            const nuevas = conocidas ? d.preguntas.filter(p => !conocidas.has(p.id)) : [];
            conocidas = new Set([...(conocidas || []), ...d.preguntas.map(p => p.id)]);
            mostrar(d); if (nuevas.length) avisar(nuevas); visto();
        } catch (e) { problema('No se pudo actualizar. Se vuelve a probar en unos segundos.'); } finally { pidiendo = false; }
    }
    $('pr-guardar').addEventListener('click', async () => {
        const b = $('pr-guardar'); b.disabled = true;
        try { await api({ accion: 'datos', texto: $('pr-datos').value }); $('pr-guardado').textContent = 'Guardado.'; } catch (e) { $('pr-guardado').textContent = e.message; }
        b.disabled = false;
    });
    $('pr-datos').addEventListener('input', () => { $('pr-guardado').textContent = ''; });

    // El reloj va aparte porque el navegador frena los de las pestañas que no se están mirando
    try { new Worker(URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${CADA})`], { type: 'text/javascript' }))).onmessage = consultar; } catch (e) { setInterval(consultar, CADA); }
    document.addEventListener('seccion', () => { visto(); if (!completo) consultar(); });
    document.addEventListener('visibilitychange', visto);
    window.addEventListener('message', (e) => { if (e.origin === location.origin && e.data && e.data.tipo === 'ml-login' && e.data.ok) { parado = false; consultar(); } });
    pintarAvisos(); CUENTA.cargada.then(consultar);
})();
