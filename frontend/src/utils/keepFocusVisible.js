// En el celular, el campo que se está completando tiene que quedar a la vista
// arriba del teclado: dentro de los diálogos o con barras fijas abajo el navegador
// a veces lo deja tapado. Cuando el teclado termina de abrir (cambia el tamaño
// visible) se lo centra en lo que queda de pantalla.
const FIELDS = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]), textarea, [contenteditable="true"]';
// Lo que tapan las barras fijas de abajo y la cabecera, más un margen.
const BOTTOM_GAP = 96;
const TOP_GAP = 72;

function reveal(el) {
    if (document.activeElement !== el || !el.isConnected) return;
    const vv = window.visualViewport;
    const top = vv ? vv.offsetTop : 0;
    const height = vv ? vv.height : window.innerHeight;
    const r = el.getBoundingClientRect();
    if (r.top < top + TOP_GAP || r.bottom > top + height - BOTTOM_GAP) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
}

export function keepFocusVisible() {
    if (!window.matchMedia?.('(pointer: coarse)').matches) return;
    document.addEventListener('focusin', (e) => {
        const el = e.target;
        if (!el.matches?.(FIELDS) || el.readOnly) return;
        const vv = window.visualViewport;
        let done = false;
        const go = () => {
            if (done) return;
            done = true;
            vv?.removeEventListener('resize', go);
            setTimeout(() => reveal(el), 60);
        };
        vv?.addEventListener('resize', go);
        // Si el teclado ya estaba abierto (pasando de un campo a otro), no hay resize.
        setTimeout(go, 350);
    });
}
