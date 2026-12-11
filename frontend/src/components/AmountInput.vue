<script setup>
import KeypadSheet from '@/components/KeypadSheet.vue';
import { usePrefs } from '@/service/prefs';
import { evalExpr } from '@/utils/keypadExpr';
import { computed, ref, watch } from 'vue';

// Campo de monto. En el celular (con el teclado de la app prendido en Ajustes)
// abre el teclado de la app abajo; si no, es un InputNumber común.
const props = defineProps({
    inputId: { type: String, default: undefined },
    label: { type: String, default: 'Monto' },
    currency: { type: String, default: '' },
    placeholder: { type: String, default: '0' },
    autofocus: { type: Boolean, default: false },
    // Grande y centrado (el monto principal de un formulario).
    big: { type: Boolean, default: false }
});
const model = defineModel({ type: Number, default: null });
const emit = defineEmits(['input']);

const prefs = usePrefs();
const key = `amt-${Math.random().toString(36).slice(2, 9)}`;
const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
const useKeypad = computed(() => prefs.keypad && touch);

const toExpr = (v) => (v ? String(v).replace('.', ',') : '');
const expr = ref(toExpr(model.value));
const open = ref(false);
watch(expr, (v) => {
    const n = evalExpr(v) || null;
    if (n !== model.value) {
        model.value = n;
        emit('input');
    }
});
watch(model, (v) => {
    if ((v ?? 0) !== evalExpr(expr.value)) expr.value = toExpr(v);
});
const shown = computed(() => (model.value != null ? model.value.toLocaleString('es-AR', { maximumFractionDigits: 2 }) : ''));
</script>

<template>
    <template v-if="useKeypad">
        <button :id="inputId" type="button" class="p-inputtext p-component amount-field" :class="{ focus: open, 'amount-big': big }" :data-keypad-trigger="key" @click="open = true">
            <span v-if="shown" class="amount">{{ shown }}</span>
            <span v-else class="ph">{{ placeholder }}</span>
            <span v-if="open" class="caret" />
        </button>
        <KeypadSheet v-model="expr" v-model:open="open" :label="label" :currency="currency" :triggerKey="key" />
    </template>
    <InputNumber
        v-else
        v-model="model"
        :inputId="inputId"
        mode="decimal"
        locale="es-AR"
        :minFractionDigits="0"
        :maxFractionDigits="2"
        :min="0"
        :placeholder="placeholder"
        :autofocus="autofocus"
        fluid
        :class="{ 'amount-big': big }"
        @input="emit('input')"
    />
</template>

<style scoped>
.amount-field {
    display: flex;
    align-items: center;
    width: 100%;
    min-height: 2.5rem;
    text-align: left;
    cursor: pointer;
    font: inherit;
}
.amount-field.focus {
    border-color: var(--p-primary-color);
    box-shadow: 0 0 0 1px var(--p-primary-color);
}
.ph {
    color: var(--p-inputtext-placeholder-color, var(--p-text-muted-color));
}
.caret {
    width: 2px;
    height: 1.2rem;
    margin-left: 2px;
    background: var(--p-primary-600);
    animation: blink 1s steps(1) infinite;
}
@keyframes blink {
    50% {
        opacity: 0;
    }
}
/* Monto grande: sin caja, centrado; una línea abajo marca dónde se escribe. */
.amount-big.amount-field,
.amount-big :deep(.p-inputnumber-input) {
    justify-content: center;
    text-align: center;
    font-size: 2.4rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    min-height: 3.6rem;
    padding: 0.2rem 0.5rem;
    border: 0;
    border-bottom: 2px solid var(--p-content-border-color);
    border-radius: 0;
    background: transparent;
    box-shadow: none;
}
.amount-big.amount-field.focus,
.amount-big :deep(.p-inputnumber-input:focus) {
    border-bottom-color: var(--p-primary-color);
    box-shadow: none;
}
.amount-big .caret {
    height: 2.2rem;
}
</style>
