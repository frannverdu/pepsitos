// Montos tipo calculadora para el teclado de la carga rápida: "1200,5+350-100".

// Aplica una tecla ('0'-'9', '00', ',', '+', '-', 'back') y devuelve la expresión nueva.
export function applyKey(s, k) {
    const last = s.at(-1) ?? '';
    const term = s.split(/[+-]/).at(-1);
    if (k === 'back') return s.slice(0, -1);
    if (k === '+' || k === '-') {
        if (!s) return s;
        return /[+-]/.test(last) || last === ',' ? s.slice(0, -1) + k : s + k;
    }
    if (k === ',') {
        if (term.includes(',')) return s;
        return s + (term === '' ? '0,' : ',');
    }
    // Hasta dos decimales, sin ceros a la izquierda y sin números absurdos.
    if (term.includes(',') && term.split(',')[1].length >= 2) return s;
    if (k === '00' && (term === '' || term === '0')) return s;
    if (s.replace(/[^0-9]/g, '').length > 13) return s;
    if (term === '0') s = s.slice(0, -1);
    return s + k;
}

// Resultado de la expresión (0 si está vacía).
export function evalExpr(s) {
    let total = 0;
    for (const m of s.matchAll(/([+-]?)([0-9]+(?:,[0-9]*)?)/g)) {
        const v = Number(m[2].replace(',', '.'));
        total += m[1] === '-' ? -v : v;
    }
    return Math.round(total * 100) / 100;
}

// Un término como se escribió, con puntos de miles: "12000,5" -> "12.000,5".
function prettyTerm(t) {
    const [int, dec] = t.split(',');
    const withDots = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return dec === undefined ? withDots : `${withDots},${dec}`;
}

// La expresión lista para mostrar: "1.200 + 350 − 100".
export function prettyExpr(s) {
    return s
        .split(/([+-])/)
        .map((p) => (p === '+' ? ' + ' : p === '-' ? ' − ' : prettyTerm(p)))
        .join('');
}

export const hasOps = (s) => /[+-]/.test(s);
