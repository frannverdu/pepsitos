import { onBeforeUnmount, onMounted, ref } from 'vue';

// Tirar para actualizar en el celular: arrastrando hacia abajo desde arriba de
// todo aparece una flechita; al soltarla pasado el umbral se llama a `onRefresh`.
const THRESHOLD = 70;
const MAX = 110;

export function usePullToRefresh(onRefresh) {
    const pull = ref(0);
    const refreshing = ref(false);
    let startY = null;
    let armed = false;

    // No en compu, ni con un diálogo o menú abierto, ni si la página no está arriba de todo.
    const canStart = () =>
        window.matchMedia('(pointer: coarse)').matches &&
        window.scrollY <= 0 &&
        !refreshing.value &&
        !document.querySelector('.p-dialog-mask, .p-drawer-mask, .p-popover, .p-select-overlay, .p-datepicker-panel');

    function start(e) {
        startY = e.touches.length === 1 && canStart() ? e.touches[0].clientY : null;
        armed = false;
    }
    function move(e) {
        if (startY === null) return;
        const dy = e.touches[0].clientY - startY;
        if (dy <= 0 || window.scrollY > 0) {
            pull.value = 0;
            return;
        }
        // Resistencia: cuanto más tirás, menos se mueve.
        pull.value = Math.min(MAX, dy * 0.5);
        if (e.cancelable) e.preventDefault();
        if (!armed && pull.value >= THRESHOLD) {
            armed = true;
            navigator.vibrate?.(8);
        } else if (armed && pull.value < THRESHOLD) armed = false;
    }
    async function end() {
        if (startY === null) return;
        startY = null;
        if (pull.value >= THRESHOLD) {
            refreshing.value = true;
            pull.value = THRESHOLD * 0.75;
            const minWait = new Promise((r) => setTimeout(r, 600));
            await Promise.allSettled([onRefresh(), minWait]);
            refreshing.value = false;
        }
        pull.value = 0;
    }

    onMounted(() => {
        window.addEventListener('touchstart', start, { passive: true });
        window.addEventListener('touchmove', move, { passive: false });
        window.addEventListener('touchend', end);
        window.addEventListener('touchcancel', end);
    });
    onBeforeUnmount(() => {
        window.removeEventListener('touchstart', start);
        window.removeEventListener('touchmove', move);
        window.removeEventListener('touchend', end);
        window.removeEventListener('touchcancel', end);
    });

    return { pull, refreshing, threshold: THRESHOLD };
}
