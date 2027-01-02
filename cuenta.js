// Cuenta de Mercado Libre elegida en el menú. Toda la app trabaja con una sola a la vez: al cambiarla se recarga la
// página, así no queda nada de la otra a la vista. Cada pestaña recuerda la suya. Se carga antes que el resto.
const CUENTA = (() => {
    const CLAVE = 'cuenta', PRINCIPAL = '1159238698';
    const leer = () => { try { return sessionStorage.getItem(CLAVE) || localStorage.getItem(CLAVE); } catch (e) { return null; } };
    const guardar = (id) => { try { sessionStorage.setItem(CLAVE, id); localStorage.setItem(CLAVE, id); return leer() === id; } catch (e) { return false; } };
    let avisar;
    const C = { id: leer(), lista: [], cargada: new Promise(r => { avisar = r; }) };
    C.esPrincipal = () => !C.id || C.id === PRINCIPAL;
    C.varias = () => C.lista.length > 1;
    const nombre = (c) => c ? String(c.nick || 'Cuenta ' + c.uid).replace(/_/g, ' ') : '';
    C.nombre = () => nombre(C.lista.find(c => c.uid === C.id));
    // Lo que se guarda en este navegador (competidores a mano, marcadas como listas…) también va por cuenta
    C.clave = (k) => C.esPrincipal() ? k : k + '.' + C.id;
    C.archivo = () => C.varias() ? C.nombre().replace(/[^\p{L}\d]+/gu, '_') + '_' : '';

    // Todos los pedidos a la app dicen para qué cuenta son
    const original = window.fetch.bind(window);
    window.fetch = (url, op = {}) => typeof url === 'string' && url.startsWith('/api/ml/') && C.id ? original(url, { ...op, headers: { ...op.headers, 'X-Cuenta': C.id } }) : original(url, op);

    const ir = (id) => { if (guardar(id)) location.reload(); };
    const conectar = () => { if (!window.open('/api/ml/login', 'ml-login', 'width=620,height=760')) location.href = '/api/ml/login'; };
    function pintar() {
        const caja = document.getElementById('nav-cuenta'), sel = caja.querySelector('select');
        caja.hidden = !C.lista.length;
        sel.replaceChildren(...C.lista.map(c => new Option(nombre(c), c.uid, false, c.uid === C.id)), new Option('Conectar otra cuenta…', '+'));
        document.getElementById('nav-cuenta-movil').textContent = C.varias() ? C.nombre() : '';
    }
    async function elegir(e) {
        const id = e.target.value; e.target.value = C.id;
        if (id === C.id) return;
        if (id === '+') {
            const s = await Swal.fire({ title: 'Conectar otra cuenta', text: 'Se abre Mercado Libre. Tenés que haber entrado en este navegador con el usuario dueño de esa cuenta: con un colaborador no funciona.', showCancelButton: true, confirmButtonText: 'Abrir Mercado Libre', cancelButtonText: 'Cancelar' });
            if (s.isConfirmed) conectar();
            return;
        }
        // Los Excel de Pedidos y de Envíos a Full no se guardan: se pierden al recargar
        if (document.querySelector('#tab-pedidos .uploaded, #tab-restock-full .uploaded')) {
            const s = await Swal.fire({ title: '¿Cambiar de cuenta?', text: 'Vas a tener que volver a subir los Excel que cargaste en Pedidos o en Envíos a Full.', icon: 'warning', showCancelButton: true, confirmButtonText: 'Cambiar', cancelButtonText: 'Quedarme' });
            if (!s.isConfirmed) return;
        }
        ir(id);
    }
    document.addEventListener('change', (e) => { if (e.target.closest('#nav-cuenta')) elegir(e); });

    // d: respuesta de /api/ml/resumen, o null si no hay sesión
    C.recibir = (d) => {
        if (d && d.cuenta && d.cuenta !== C.id) {
            const antes = C.id; C.id = d.cuenta;
            // Ya se había mostrado algo con otra cuenta: se empieza de nuevo
            if (guardar(d.cuenta) && (antes || !C.esPrincipal())) { location.reload(); return; }
        }
        C.lista = ((d && d.cuentas) || []).filter(c => c.conectada);
        pintar(); avisar();
    };
    return C;
})();
