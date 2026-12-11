import { onBeforeUnmount, onMounted } from 'vue';

// App instalada (sin barra del navegador): deslizar desde el borde izquierdo
// hacia la derecha vuelve a la pantalla anterior, como en las apps nativas.
// En el navegador no hace nada: Safari y Chrome ya tienen su propio gesto y
// se volvería dos veces.
const EDGE = 24; // ancho de la franja del borde, en píxeles
const MIN_DX = 70;

export function useEdgeBack(router) {
    let start = null;
    const standalone = () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

    function onStart(e) {
        const t = e.touches[0];
        start = e.touches.length === 1 && t.clientX <= EDGE && standalone() && window.history.state?.back && !document.querySelector('.p-dialog-mask, .p-drawer') ? { x: t.clientX, y: t.clientY } : null;
    }
    function onEnd(e) {
        if (!start) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - start.x;
        const dy = Math.abs(t.clientY - start.y);
        start = null;
        if (dx > MIN_DX && dy < dx / 2) router.back();
    }

    onMounted(() => {
        document.addEventListener('touchstart', onStart, { passive: true });
        document.addEventListener('touchend', onEnd, { passive: true });
    });
    onBeforeUnmount(() => {
        document.removeEventListener('touchstart', onStart);
        document.removeEventListener('touchend', onEnd);
    });
}
