<script setup>
import TxAmount from '@/components/TxAmount.vue';
import CatDot from '@/components/CatDot.vue';
import { categoryLabel, KIND_LABELS } from '@/utils/format';
import { computed } from 'vue';

// Lista de movimientos para celular: agrupada por día, una fila tocable por movimiento.
const props = defineProps({
    rows: { type: Array, required: true },
    accountId: { type: String, default: null },
    showSource: { type: Boolean, default: true },
    limit: { type: Number, default: 200 }
});
const emit = defineEmits(['open']);

const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function dayTitle(date) {
    const [y, m, d] = date.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const year = y !== new Date().getFullYear() ? ` ${y}` : '';
    return `${DAYS[dt.getDay()]} ${d} ${MONTHS[m - 1]}${year}`;
}

const groups = computed(() => {
    const out = [];
    for (const t of props.rows.slice(0, props.limit)) {
        const last = out[out.length - 1];
        if (last?.date === t.date) last.items.push(t);
        else out.push({ date: t.date, title: dayTitle(t.date), items: [t] });
    }
    return out;
});

const ICONS = { transfer: 'pi pi-arrow-right-arrow-left', card_payment: 'pi pi-credit-card', income: 'pi pi-arrow-down-left', expense: 'pi pi-shopping-bag' };

function where(t) {
    if (t.kind === 'transfer') return `${t.accountName} → ${t.toAccountName}`;
    if (t.kind === 'card_payment') return `${t.accountName} → ${t.cardName}`;
    return t.cardName ?? t.accountName;
}
</script>

<template>
    <div class="flex flex-col">
        <template v-for="g in groups" :key="g.date">
            <div class="px-4 pt-3 pb-1 text-xs font-medium uppercase tracking-wide text-muted-color">{{ g.title }}</div>
            <button
                v-for="t in g.items"
                :key="t.id"
                type="button"
                class="flex items-center gap-3 px-4 py-3 text-left w-full border-0 bg-transparent active:bg-emphasis hover:bg-emphasis cursor-pointer text-color"
                @click="emit('open', t)"
            >
                <CatDot v-if="t.categoryEmoji" :color="t.categoryColor" :emoji="t.categoryEmoji" size="lg" />
                <span v-else class="flex items-center justify-center w-10 h-10 rounded-full shrink-0 text-white" :style="{ background: t.categoryColor || '#94a3b8' }">
                    <i :class="ICONS[t.kind]" />
                </span>
                <span class="flex-1 min-w-0">
                    <span class="flex items-center gap-2">
                        <span class="truncate font-medium">{{ t.description || t.categoryName || KIND_LABELS[t.kind] }}</span>
                        <Tag v-if="t.installmentTotal" :value="`${t.installmentNumber}/${t.installmentTotal}`" severity="secondary" class="shrink-0 text-xs!" />
                        <i v-if="t.recurringId" class="pi pi-replay text-xs text-muted-color" v-tooltip="'Gasto fijo'" />
                    </span>
                    <span class="block text-xs text-muted-color truncate">
                        {{ [t.loanId ? 'Préstamo' : t.adjustment ? 'Ajuste' : t.kind === 'income' && t.cardId ? 'Devolución' : t.categoryName ? categoryLabel(t.categoryName, t.categoryParentName) : t.kind === 'expense' || t.kind === 'income' ? 'Sin categoría' : KIND_LABELS[t.kind], showSource ? where(t) : null].filter(Boolean).join(' · ') }}
                    </span>
                </span>
                <TxAmount :tx="t" :accountId="accountId" class="shrink-0" />
            </button>
        </template>
        <div v-if="rows.length > limit" class="text-center text-sm text-muted-color py-3">Mostrando {{ limit }} de {{ rows.length }}. Usá los filtros para ver el resto.</div>
    </div>
</template>
