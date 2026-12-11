import { reactive } from 'vue';

// Borrar con "Deshacer": lo borrado se oculta enseguida y se borra de verdad a
// los pocos segundos, salvo que se toque Deshacer. Si se cierra la app antes,
// se borra en ese momento.
const UNDO_MS = 5000;
const pending = reactive(new Map());

// Para las listas: lo que está por borrarse no se muestra.
export function isPendingDelete(t) {
    return pending.has(t.id) || Boolean(t.installmentGroup && pending.has(`g:${t.installmentGroup}`));
}

async function commit(key) {
    const p = pending.get(key);
    if (!p) return;
    clearTimeout(p.timer);
    pending.delete(key);
    try {
        await p.run();
        await p.onDone?.();
    } catch (err) {
        p.toast.add({ severity: 'error', summary: `No se pudo borrar: ${err.message}`, life: 4000 });
        await p.onDone?.();
    }
}

// `key`: id del movimiento o `g:<grupo>` para todas las cuotas. `run`: el borrado real.
export function deleteWithUndo({ key, message, run, onDone, toast }) {
    const msg = {
        group: 'undo',
        summary: message,
        life: UNDO_MS,
        closable: false,
        undo: () => {
            const p = pending.get(key);
            if (!p) return;
            clearTimeout(p.timer);
            pending.delete(key);
            toast.remove(msg);
        }
    };
    pending.set(key, { run, onDone, toast, timer: setTimeout(() => commit(key), UNDO_MS) });
    toast.add(msg);
}

function flush() {
    for (const key of [...pending.keys()]) commit(key);
}
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush());
