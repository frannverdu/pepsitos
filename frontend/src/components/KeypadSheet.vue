<script setup>
import AmountKeypad from '@/components/AmountKeypad.vue';
import { applyKey, evalExpr, hasOps, prettyExpr } from '@/utils/keypadExpr';
import { computed, onBeforeUnmount, ref, watch } from 'vue';

// Teclado de la app abajo de todo, como el del celular: sube al tocar el monto y
// se va con "Listo", con Enter/Esc o tocando cualquier otra parte. El elemento que
// lo abre lleva `data-keypad-trigger="<triggerKey>"` para que tocarlo no lo cierre.
const expr = defineModel({ type: String, default: '' });
const open = defineModel('open', { type: Boolean, default: false });
const props = defineProps({
    label: { type: String, default: '' },
    currency: { type: String, default: '' },
    // Valor de `data-keypad-trigger` de lo que lo abre (cada teclado el suyo).
    triggerKey: { type: String, required: true }
});

const sheet = ref();
const total = computed(() => evalExpr(expr.value).toLocaleString('es-AR', { maximumFractionDigits: 2 }));

function onPointer(e) {
    if (sheet.value?.contains(e.target) || e.target.closest?.(`[data-keypad-trigger="${props.triggerKey}"]`)) return;
    open.value = false;
}
// En compu también se puede escribir con el teclado físico.
const KEYMAP = { '.': ',', ',': ',', '+': '+', '-': '-', Backspace: 'back' };
function onKey(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea, [contenteditable]')) return;
    if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        open.value = false;
        return;
    }
    const k = /^[0-9]$/.test(e.key) ? e.key : KEYMAP[e.key];
    if (!k) return;
    e.preventDefault();
    expr.value = applyKey(expr.value, k);
}
function listen(on) {
    const fn = on ? 'addEventListener' : 'removeEventListener';
    document[fn]('pointerdown', onPointer, true);
    window[fn]('keydown', onKey);
}
watch(open, (v) => listen(v), { immediate: true });
onBeforeUnmount(() => listen(false));
</script>

<template>
    <Teleport to="body">
        <Transition name="kp-sheet">
            <div v-if="open" ref="sheet" class="kp-sheet" role="dialog" aria-label="Teclado numérico">
                <div class="kp-grip" aria-hidden="true" />
                <div class="kp-head">
                    <span class="kp-label">{{ label }}</span>
                    <span class="kp-val amount">
                        <template v-if="hasOps(expr)"><small>{{ prettyExpr(expr) }} =</small> {{ total }}</template>
                        <template v-else>{{ expr ? prettyExpr(expr) : '0' }}</template>
                        <small v-if="currency" class="kp-cur">{{ currency }}</small>
                    </span>
                </div>
                <AmountKeypad v-model="expr" @done="open = false" />
            </div>
        </Transition>
    </Teleport>
</template>

<style scoped>
.kp-sheet {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 2100;
    margin: 0 auto;
    max-width: 34rem;
    padding: 0.4rem 0.9rem calc(0.9rem + env(safe-area-inset-bottom));
    background: var(--p-content-background);
    border: 1px solid var(--p-content-border-color);
    border-bottom: 0;
    border-radius: 1.4rem 1.4rem 0 0;
    box-shadow: 0 -12px 40px rgba(15, 23, 42, 0.16);
    will-change: transform;
}
.app-dark .kp-sheet {
    box-shadow: 0 -12px 40px rgba(0, 0, 0, 0.5);
}
.kp-grip {
    width: 2.4rem;
    height: 0.28rem;
    margin: 0.1rem auto 0.5rem;
    border-radius: 999px;
    background: var(--p-content-border-color);
}
.kp-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0 0.2rem 0.6rem;
}
.kp-label {
    font-size: 0.8rem;
    color: var(--p-text-muted-color);
    white-space: nowrap;
}
.kp-val {
    font-size: 1.35rem;
    font-weight: 700;
    text-align: right;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}
.kp-val small {
    font-size: 0.85rem;
    font-weight: 500;
    color: var(--p-text-muted-color);
}
.kp-cur {
    margin-left: 0.25rem;
}
.kp-sheet-enter-active {
    transition: transform 0.3s cubic-bezier(0.2, 0.9, 0.25, 1), opacity 0.2s ease;
}
.kp-sheet-leave-active {
    transition: transform 0.22s cubic-bezier(0.4, 0, 1, 1), opacity 0.2s ease;
}
.kp-sheet-enter-from,
.kp-sheet-leave-to {
    transform: translateY(105%);
    opacity: 0.6;
}
@media (prefers-reduced-motion: reduce) {
    .kp-sheet-enter-active,
    .kp-sheet-leave-active {
        transition: opacity 0.15s ease;
    }
    .kp-sheet-enter-from,
    .kp-sheet-leave-to {
        transform: none;
        opacity: 0;
    }
}
</style>
