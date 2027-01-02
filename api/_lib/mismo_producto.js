// ¿El producto que la lista del proveedor tiene con ese SKU es el que dice el título de la publicación?
// Solo avisa cuando las dos partes nombran algo y es distinto: si falta el dato, no se adivina.
const limpiar = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const medida = (t) => { const m = limpiar(t).match(/(\d{3})\s*[/\s]\s*(\d{2})\s*[/\s]?\s*Z?\s*R?\s*-?\s*(\d{2})(?!\d)/); return m ? `${m[1]}/${m[2]} R${m[3]}` : null; };
const hojaTitulo = (t) => { const m = limpiar(t).match(/(\d{1,2})\s*(?:RA|DA|TA|ER|°|º)\.?\s*HOJA/) || limpiar(t).match(/HOJA\s*(\d{1,2})\b/); return m ? m[1] : null; };
const hojaLista = (d) => (String(d).match(/^(\d{1,2})\*/) || [])[1];

const CAMIONES = {
    'Ford': /\bFORD|\bF-?C\b|\bCARGO\b|\bF-?\d{3,5}\b|\bF-?(RANGER|TRANSIT|COURIER)/, 'Volkswagen': /\bVW\b|VOLKSWAGEN|DELI[VB]ERY|CONSTELL|\bTITAN\b/,
    'Mercedes': /\bM\.? ?B\.?(?=[\s.\dA-Z])|MERCEDES|BENZ|ATEGO|\bAXOR|ACTROS|ACCELO|\bATRON\b|SPRINTER/, 'Iveco': /IVECO|STRALIS|TRA[KC]K?ER|EUROTRAK|\bDAILY\b|TECTOR|EUROCARGO/,
    'Scania': /SCANIA/, 'Volvo': /VOLVO/, 'Randon': /RANDON/, 'Renault': /RENAUL/, 'Fiat': /\bFIAT\b|DUCATO/, 'Toyota': /TOYOTA|HILUX/, 'Agrale': /AGRALE/
};
const MODELOS = { 'Daily': /\bDAILY\b/, 'Stralis': /STRALIS/, 'Trakker': /TRA[KC]K?ER|EUROTRAK/, 'Astra': /\bASTRA\b/, 'Tector': /TECTOR/, 'Eurocargo': /EUROCARGO/, 'Atego': /ATEGO/, 'Axor': /\bAXOR/, 'Actros': /ACTROS/, 'Accelo': /ACCELO/, 'Atron': /\bATRON\b/, 'Sprinter': /SPRINTER/, 'Delivery': /DELI[VB]ERY/, 'Constellation': /CONSTELL/ };
// Piezas que se confunden por tener el mismo número en distintas marcas. Los sinónimos van juntos.
const PIEZAS = { 'parrilla': /PARRILLA|\bBRAZO\b/, 'axial': /\bAXIAL|PRECAP/, 'amortiguador': /AMORTIGUADOR/, 'disco de freno': /DISCOS? (DE )?FRENO/, 'pastillas': /PASTILLA/, 'radiador': /RADIADOR/, 'homocinética': /HOMOCINETICA/,
    'embrague': /EMBRAGUE/, 'distribución': /DIST?RIBUCION/, 'bujía': /\bBUJIA/, 'bobina': /\bBOBINA/, 'termostato': /TERMOSTATO/, 'inyector': /INYECTOR/, 'extremo': /\bEXTREMO/, 'rótula': /\bROTULA/, 'bieleta': /\bBIELETA/, 'filtro': /\bFILTRO/, 'bomba de agua': /BOMBA (DE )?AGUA/ };
const nombres = (tabla, t) => Object.keys(tabla).filter(k => tabla[k].test(t));
const choca = (tabla, a, b) => { const x = nombres(tabla, a), y = nombres(tabla, b); return x.length && y.length && !x.some(k => y.includes(k)) ? [x[0], y[0]] : null; };

// null, o { texto, hoja } (hoja: la que pide el título, cuando lo único distinto es eso)
function diferencia(titulo, prov, detalle) {
    const t = limpiar(titulo), d = limpiar(detalle).replace(/\([A-Z0-9.]+\)\s*$/, '');
    if (prov === 'stock') { const a = medida(t), b = medida(d); return a && b && a !== b ? { texto: `El título dice ${a} y tu lista ${b}` } : null; }
    if (prov === 'etman') { const c = choca(PIEZAS, t, d); return c ? { texto: `El título dice ${c[0]} y tu lista ${c[1]}` } : null; }
    if (prov !== 'asicha') return null;
    const c = choca(CAMIONES, t, d) || choca(MODELOS, t, d), a = hojaTitulo(t), b = hojaLista(d);
    if (c) return { texto: `El título dice ${c[0]} y tu lista ${c[1]}` };
    if (a && b && a !== b) return { texto: `El título dice hoja ${a} y tu lista hoja ${b}`, hoja: a };
    if (b && /\bCOMPLETO\b/.test(t)) return { texto: `El título dice completo y tu lista es solo la hoja ${b}` };
    return null;
}
// Sí solo cuando además hay algo que lo confirme
function mismoProducto(titulo, prov, detalle) {
    if (diferencia(titulo, prov, detalle)) return false;
    if (prov === 'asicha') { const h = hojaLista(detalle); return !!h && h === hojaTitulo(titulo); }
    if (medida(titulo) || medida(detalle)) return medida(titulo) === medida(detalle);
    const palabra = limpiar(detalle).match(/[A-Z]{4,}/);
    return !!palabra && limpiar(titulo).includes(palabra[0].replace(/E?S$/, ''));
}
module.exports = { medida, hojaLista, diferencia, mismoProducto };
