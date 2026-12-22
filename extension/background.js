// Lee https://www.mercadolibre.com.ar/p/<catálogo>/s (la lista de "opciones de compra" de cada producto)
// desde una pestaña de Mercado Libre del propio navegador del usuario, con su sesión y a ritmo humano.
// Si Mercado Libre pide verificación, se frena y se avisa: nunca se intenta saltarla.

const LOTE = 8;

// Se ejecuta DENTRO de la pestaña de Mercado Libre (mismo origen: sin CORS, con las cookies del usuario)
async function leerCatalogos(catalogos) {
    const out = {};
    const espera = (ms) => new Promise(r => setTimeout(r, ms));
    for (const cat of catalogos) {
        try {
            const r = await fetch('/p/' + cat + '/s', { credentials: 'include' });
            const h = await r.text();
            if (/suspicious-traffic|account-verification/.test(h)) { out[cat] = { error: 'verificacion' }; break; }
            if (!r.ok) { out[cat] = { error: 'http_' + r.status }; continue; }
            const vistos = {};
            const ofertas = [];
            const re = /\{"item_id":"(MLA\d+)","price":([\d.]+)([^{}]*)\}/g;
            let m;
            while ((m = re.exec(h))) {
                if (vistos[m[1]]) continue;
                vistos[m[1]] = 1;
                const resto = m[3];
                if (/"item_condition":"(?!new")/.test(resto)) continue;   // solo nuevos
                const sid = resto.match(/"seller_id":(\d+)/);
                const snm = resto.match(/"seller_name":"([^"]*)"/);
                const orig = resto.match(/"original_price":([\d.]+)/);
                ofertas.push({
                    mla: m[1], precio: +m[2], precioLista: orig ? +orig[1] : null,
                    sellerId: sid ? sid[1] : '', vendedor: snm ? snm[1] : '',
                    full: /"has_full_filment":true/.test(resto)
                });
            }
            out[cat] = { ofertas };
        } catch (e) { out[cat] = { error: 'red' }; }
        await espera(900 + Math.random() * 900);
    }
    return out;
}

async function pestanaMl() {
    const existentes = await chrome.tabs.query({ url: 'https://www.mercadolibre.com.ar/*' });
    if (existentes.length) return { id: existentes[0].id, creada: false };
    const t = await chrome.tabs.create({ url: 'https://www.mercadolibre.com.ar/robots.txt', active: false });
    await new Promise((resolve) => {
        const f = (id, info) => { if (id === t.id && info.status === 'complete') { chrome.tabs.onUpdated.removeListener(f); resolve(); } };
        chrome.tabs.onUpdated.addListener(f);
        setTimeout(resolve, 15000);
    });
    return { id: t.id, creada: true };
}

chrome.runtime.onConnect.addListener((puerto) => {
    if (puerto.name !== 'mlcomp') return;
    let vivo = true;
    puerto.onDisconnect.addListener(() => { vivo = false; });
    puerto.onMessage.addListener(async (msg) => {
        const catalogos = [...new Set(msg.catalogos || [])];
        let tab = null;
        try {
            tab = await pestanaMl();
            let hechos = 0;
            for (let i = 0; i < catalogos.length && vivo; i += LOTE) {
                const parte = catalogos.slice(i, i + LOTE);
                const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: leerCatalogos, args: [parte] });
                const datos = (res && res.result) || {};
                hechos += parte.length;
                const bloqueado = Object.values(datos).some(d => d && d.error === 'verificacion');
                puerto.postMessage({ datos, hechos, total: catalogos.length });
                if (bloqueado) { puerto.postMessage({ fin: true, error: 'verificacion' }); return; }
            }
            if (vivo) puerto.postMessage({ fin: true });
        } catch (e) {
            try { puerto.postMessage({ fin: true, error: 'fallo: ' + (e && e.message || e) }); } catch (x) { /* cerrado */ }
        } finally {
            if (tab && tab.creada) chrome.tabs.remove(tab.id).catch(() => {});
        }
    });
});
