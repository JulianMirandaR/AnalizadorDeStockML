// Puente entre la página del Analizador y la extensión. La página pide leer una lista de productos
// de catálogo; la extensión los lee en una pestaña de Mercado Libre y devuelve los vendedores y precios.
document.documentElement.dataset.mlcomp = '1';

const puertos = {};
window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data) return;
    if (e.data.tipo === 'mlcomp-ping') {
        window.postMessage({ tipo: 'mlcomp-listo' }, location.origin);
        return;
    }
    if (e.data.tipo === 'mlcomp-cancelar') {
        const p = puertos[e.data.id];
        if (p) { try { p.disconnect(); } catch (err) { /* ya cerrado */ } delete puertos[e.data.id]; }
        return;
    }
    if (e.data.tipo !== 'mlcomp-pedir') return;
    const id = e.data.id;
    const catalogos = (Array.isArray(e.data.catalogos) ? e.data.catalogos : []).filter(c => /^MLA\d+$/.test(c)).slice(0, 2000);
    let puerto;
    try { puerto = chrome.runtime.connect({ name: 'mlcomp' }); }
    catch (err) { window.postMessage({ tipo: 'mlcomp-resp', id, fin: true, error: 'extension_recargada' }, location.origin); return; }
    puertos[id] = puerto;
    puerto.onMessage.addListener((m) => window.postMessage({ tipo: 'mlcomp-resp', id, ...m }, location.origin));
    puerto.onDisconnect.addListener(() => window.postMessage({ tipo: 'mlcomp-resp', id, desconectado: true }, location.origin));
    puerto.postMessage({ catalogos });
});

window.postMessage({ tipo: 'mlcomp-listo' }, location.origin);
