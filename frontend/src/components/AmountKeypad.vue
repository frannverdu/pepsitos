<script setup>
import { applyKey } from '@/utils/keypadExpr';

// Teclado numérico de la carga rápida: números grandes, coma, y + / − para
// sumar o restar varios montos (por ejemplo, un ticket con dos cosas).
const expr = defineModel({ type: String, default: '' });
const emit = defineEmits(['done']);

const KEYS = ['1', '2', '3', 'back', '4', '5', '6', '+', '7', '8', '9', '-', ',', '0', '00', 'done'];

function press(k) {
    navigator.vibrate?.(6);
    if (k === 'done') return emit('done');
    expr.value = applyKey(expr.value, k);
}
const label = { back: null, done: 'Listo', '-': '−' };
</script>

<template>
    <div class="keypad" role="group" aria-label="Teclado numérico">
        <button
            v-for="k in KEYS"
            :key="k"
            type="button"
            class="key"
            :class="{ op: k === '+' || k === '-', done: k === 'done', back: k === 'back' }"
            :aria-label="k === 'back' ? 'Borrar' : k === 'done' ? 'Listo' : k === '-' ? 'Restar' : k === '+' ? 'Sumar' : k"
            @click="press(k)"
        >
            <i v-if="k === 'back'" class="pi pi-delete-left" />
            <template v-else>{{ label[k] ?? k }}</template>
        </button>
    </div>
</template>

<style scoped>
.keypad {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 0.5rem;
    animation: fade-up 0.25s ease both;
}
.key {
    height: 3.4rem;
    border: 0;
    border-radius: 1rem;
    background: var(--p-content-background);
    border: 1px solid var(--p-content-border-color);
    color: var(--p-text-color);
    font: inherit;
    font-size: 1.45rem;
    font-weight: 600;
    cursor: pointer;
    user-select: none;
    -webkit-tap-highlight-color: transparent;
    transition: transform 0.08s ease, background 0.15s ease;
}
.key:active {
    transform: scale(0.94);
    background: var(--p-content-hover-background);
}
.key.op,
.key.back {
    color: var(--p-primary-color);
    background: color-mix(in srgb, var(--p-primary-color) 9%, var(--p-content-background));
}
.key.done {
    background: var(--p-primary-color);
    border-color: var(--p-primary-color);
    color: #fff;
    font-size: 1rem;
    font-weight: 700;
}
</style>
