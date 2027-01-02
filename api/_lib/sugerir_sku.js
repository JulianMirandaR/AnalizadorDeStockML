// Para una publicación cuyo SKU es de otro producto: qué código de las listas coincide con el título.
// Solo sugiere si queda claro (hasta 3 códigos, o una misma familia de hojas). Ante la duda, no dice nada.
// Incluye el costo: muchas veces el precio se calculó con el del SKU equivocado y con el correcto se pierde plata.
const { limpiar, medida, hojaTitulo, hojaLista, CAMIONES, MODELOS, PIEZAS, nombres, diferencia } = require('./mismo_producto');
const plata = (x) => '$ ' + Math.round(x).toLocaleString('es-AR');
const comparten = (a, b) => a.some(x => b.includes(x));

// ---- Elásticos ----
function rasgos(texto, esTitulo) {
    const t = limpiar(texto).replace(/\([A-Z0-9.]+\)\s*$/, '');
    const suelta = esTitulo && t.match(/^ELASTICO (?:PARABOLICO )?(\d{1,2})(?:RA|DA|DO|TA|TO|ER)?\b(?! ?TN| ?TON)/);
    const eje = (t.match(/\b(\d)\s*(?:°|º|\*)\s*EJE/) || [])[1];
    const sinHoja = t.replace(/^\d{1,2}\*/, '').replace(/HOJA\s*\d{1,2}\b/, '').replace(/\d{1,2}\s*(?:RA|DA|DO|TA|TO|ER|°|º)\.?\s*(HOJA)?/g, ' ');
    return {
        camion: nombres(CAMIONES, t), modelo: nombres(MODELOS, t), eje, hoja: esTitulo ? hojaTitulo(t) || (suelta && suelta[1]) || null : hojaLista(t) || null, completo: /\bCOMPLETO\b/.test(t),
        sup: /SUPLEMENT|\bSUP\b/.test(t), lado: /DELANTER|\bDRO\b/.test(t) ? 'D' : /TRASER|\bTRO\b|\bT (LARGO|CORTO|PA)/.test(t) ? 'T' : null, largo: (t.match(/\b(LARGO|CORTO)\b/) || [])[1],
        datos: [...new Set([...(sinHoja.replace(/\b\dX\d\b/g, ' ').match(/\d{2,}/g) || []), ...(t.match(/\b\dX\d\b|\bD\/D\b/g) || [])])]
    };
}
function elasticos(titulo, sku, precio, filas) {
    const a = rasgos(titulo, true), familia = (s) => String(s).split('.')[0].toUpperCase();
    if (!a.camion.length) return [];
    // Un juego entero no puede ser la hoja que se vende a la tercera parte de su costo
    const r = filas.filter(f => f.costo < precio * 3).map(f => {
        const b = f.rasgos = f.rasgos || rasgos(f.detalle, false);
        if (!comparten(a.camion, b.camion) || (a.modelo.length && !comparten(a.modelo, b.modelo)) || (a.hoja && a.hoja !== b.hoja) || a.sup !== b.sup) return null;
        if ((a.lado && b.lado && a.lado !== b.lado) || (a.largo && b.largo && a.largo !== b.largo) || (a.eje && b.eje && a.eje !== b.eje)) return null;
        const comunes = a.datos.filter(x => b.datos.includes(x));
        // 6x4 y 8x4 solos no alcanzan para decir que es el mismo camión
        if (a.datos.some(x => !/X/.test(x)) && !a.modelo.length && !comunes.some(x => !/X/.test(x))) return null;
        return { f, puntos: comunes.reduce((s, x) => s + (/X/.test(x) ? 1 : 2), 0) + (a.largo && a.largo === b.largo ? 2 : 0) + (a.eje && a.eje === b.eje ? 2 : 0) + (familia(f.codigo) === familia(sku) ? 1 : 0) };
    }).filter(Boolean);
    const max = Math.max(0, ...r.map(x => x.puntos));
    const l = max ? r.filter(x => x.puntos === max).map(x => x.f) : [], enteros = l.filter(f => !f.rasgos.hoja);
    return a.completo && enteros.length ? enteros : l;
}

// ---- Cubiertas ----
const COMUNES = new Set(['NEUMATICO', 'NEUMATICOS', 'CUBIERTA', 'CUBIERTAS', 'LLANTA', 'INDICE', 'VELOCIDAD', 'RENDIMIENTO', 'CALIDAD', 'AUTO', 'NUEVO', 'UTILITARIO', 'CAMIONETA', 'PARA', 'MAYOR', 'SEGURIDAD']);
function cubiertas(titulo, filas) {
    const m = medida(titulo), t = limpiar(titulo); if (!m) return [];
    const codigos = t.match(/\b[A-Z]{2,3}\d{2,4}\b/g) || [], palabras = (t.match(/\b[A-Z]{4,}\b/g) || []).filter(p => !COMUNES.has(p));
    const r = filas.filter(f => medida(f.detalle) === m).map(f => {
        const d = limpiar(f.detalle), tiene = (p) => new RegExp(`\\b${p}\\b`).test(d);
        if (codigos.length && !codigos.some(tiene)) return null;
        return { f, puntos: palabras.filter(tiene).length + (codigos.length ? 2 : 0) };
    }).filter(x => x && x.puntos >= 2);
    const max = Math.max(0, ...r.map(x => x.puntos));
    return r.filter(x => x.puntos === max).map(x => x.f);
}

// ---- Repuestos: el mismo número en otra marca ----
const repuestos = (titulo, mismos) => mismos.filter(f => comparten(nombres(PIEZAS, limpiar(titulo)), nombres(PIEZAS, limpiar(f.detalle))) && !diferencia(titulo, 'etman', f.detalle));

// filas: [{ codigo, detalle, costo }] de la misma lista. mismos: las que tienen el mismo número (Etman).
function sugerir({ titulo, sku, precio }, prov, filas, mismos = []) {
    const r = prov === 'asicha' ? elasticos(titulo, sku, precio || Infinity, filas) : prov === 'stock' ? cubiertas(titulo, filas) : repuestos(titulo, mismos);
    const l = [...new Map(r.map(f => [f.codigo, f])).values()], uno = (f) => `${f.codigo} (${f.detalle.replace(/\s*\([A-Z0-9.]+\)\s*$/i, '').trim()}), cuesta ${plata(f.costo)}`;
    if (!l.length) return null;
    const ojo = (costo) => costo > precio ? '. Ojo: cuesta más que tu precio' : '';
    const familias = new Set(l.map(f => f.codigo.replace(/\.\w+$/, '')));
    if (prov === 'asicha' && l.length > 1 && familias.size === 1) {
        const suma = l.reduce((s, f) => s + f.costo, 0), costos = l.map(f => f.costo), nombre = l[0].detalle.replace(/^\d+\*\s*|\s*\([A-Z0-9.]+\)\s*$/gi, '').trim();
        if (/\bCOMPLETO\b/.test(limpiar(titulo))) return `${l.map(f => f.codigo).join(' + ')} (${nombre}), suman ${plata(suma)}${ojo(suma)}`;
        return `${[...familias][0]}, falta confirmar qué hoja (${nombre}), cuesta desde ${plata(Math.min(...costos))}${ojo(Math.min(...costos))}`;
    }
    return l.length <= 3 ? l.map(uno).join(' o ') + ojo(Math.min(...l.map(f => f.costo))) : null;
}
module.exports = { sugerir };
