// Hojas de abajo en el celular: arrastrar la cabecera (o la manija) hacia abajo
// cierra el formulario, como en las apps nativas. Si se suelta antes de bajar
// lo suficiente, vuelve a su lugar.
const CLOSE_AT = 90; // píxeles

export function sheetSwipe() {
    let drag = null;

    document.addEventListener(
        'touchstart',
        (e) => {
            if (!window.matchMedia('(max-width: 575px)').matches || e.touches.length !== 1) return;
            const header = e.target.closest('.p-dialog-header');
            const dialog = header?.closest('.p-dialog');
            if (!dialog || dialog.parentElement?.classList.contains('p-dialog-top')) return;
            if (e.target.closest('button, input, a')) return;
            drag = { dialog, y0: e.touches[0].clientY, dy: 0 };
            dialog.style.transition = 'none';
        },
        { passive: true }
    );

    document.addEventListener(
        'touchmove',
        (e) => {
            if (!drag) return;
            drag.dy = Math.max(0, e.touches[0].clientY - drag.y0);
            drag.dialog.style.transform = `translateY(${drag.dy}px)`;
        },
        { passive: true }
    );

    const end = () => {
        if (!drag) return;
        const { dialog, dy } = drag;
        drag = null;
        dialog.style.transition = 'transform 0.2s ease';
        if (dy > CLOSE_AT) {
            dialog.style.transform = 'translateY(100%)';
            setTimeout(() => dialog.querySelector('.p-dialog-close-button')?.click(), 150);
        } else {
            dialog.style.transform = '';
            setTimeout(() => (dialog.style.transition = ''), 200);
        }
    };
    document.addEventListener('touchend', end);
    document.addEventListener('touchcancel', end);
}
