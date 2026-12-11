<script setup>
import { money } from '@/utils/format';
import { computed } from 'vue';

// Monto con signo según el tipo; si el precio era en otra moneda (ej. US$ 10 pagados en
// pesos) se muestra el precio y abajo lo que se cobró. `accountId`: desde qué cuenta se mira una transferencia.
const props = defineProps({ tx: { type: Object, required: true }, accountId: { type: String, default: null } });

const view = computed(() => {
    const t = props.tx;
    if (t.kind === 'income') return { sign: '+', amount: t.amount, cur: t.currency, cls: 'text-green-600 dark:text-green-400' };
    if (t.kind === 'transfer') {
        if (props.accountId && t.toAccountId === props.accountId) return { sign: '+', amount: t.toAmount, cur: t.toCurrency, cls: 'text-green-600 dark:text-green-400' };
        if (props.accountId) return { sign: '−', amount: t.amount, cur: t.currency, cls: '' };
        return { sign: '', amount: t.amount, cur: t.currency, cls: 'text-muted-color' };
    }
    return { sign: '−', amount: t.amount, cur: t.currency, cls: '' };
});
</script>

<template>
    <span v-if="tx.originalCurrency" class="inline-flex flex-col items-end leading-tight">
        <span class="amount font-semibold" :class="view.cls">{{ view.sign }}{{ money(tx.originalAmount, tx.originalCurrency) }}</span>
        <small class="amount text-muted-color font-normal" :title="`Se cobró ${money(view.amount, view.cur)}`">{{ money(view.amount, view.cur) }}</small>
    </span>
    <span v-else class="amount font-semibold" :class="view.cls">{{ view.sign }}{{ money(view.amount, view.cur) }}</span>
</template>
