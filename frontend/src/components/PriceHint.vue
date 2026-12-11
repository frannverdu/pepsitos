<script setup>
import { money, shortDate } from '@/utils/format';
import { computed } from 'vue';

// Debajo de la descripción: cuánto pagaste la última vez y cuánto cambió el
// precio contra hace unos meses.
const props = defineProps({
    price: { type: Object, default: null },
    canUse: { type: Boolean, default: false }
});
const emit = defineEmits(['use']);

// Sin decimales cuando son ,00 para que entre en una línea.
const fmt = (a, cur) => money(a, cur).replace(/,00$/, '');
const c = computed(() => props.price?.compare ?? null);
const last = computed(() => props.price?.last ?? null);
const tone = computed(() => (!c.value || Math.abs(c.value.pct) < 1 ? 'flat' : c.value.pct > 0 ? 'up' : 'down'));
</script>

<template>
    <div v-if="last" class="price-hint">
        <i class="pi pi-history text-xs" />
        <span class="txt">
            Última vez <b>{{ fmt(last.amount, last.currency) }}</b> el {{ shortDate(last.date) }}<template v-if="c">
                · hace {{ c.months }} {{ c.months === 1 ? 'mes' : 'meses' }} {{ fmt(c.then.amount, c.currency) }}
                <span class="pct" :class="tone">{{ tone === 'flat' ? 'igual' : `${c.pct > 0 ? '▲' : '▼'} ${Math.abs(c.pct).toLocaleString('es-AR')}%` }}</span>
            </template>
        </span>
        <button v-if="canUse" type="button" class="use" :aria-label="`Usar ${money(last.amount, last.currency)}`" @click="emit('use', last)">Usar</button>
    </div>
</template>

<style scoped>
.price-hint {
    display: flex;
    align-items: flex-start;
    gap: 0.4rem;
    font-size: 0.8rem;
    color: var(--p-text-muted-color);
}
.price-hint > .pi {
    margin-top: 0.2rem;
}
.txt {
    flex: 1;
    min-width: 0;
    line-height: 1.45;
}
.price-hint b {
    color: var(--p-text-color);
    font-weight: 600;
}
.pct {
    font-weight: 600;
    padding: 0 0.35rem;
    border-radius: 999px;
    white-space: nowrap;
}
.pct.up {
    color: #b91c1c;
    background: #fee2e2;
}
.pct.down {
    color: #047857;
    background: #d1fae5;
}
.pct.flat {
    color: var(--p-text-muted-color);
    background: var(--p-content-hover-background);
}
.app-dark .pct.up {
    color: #fca5a5;
    background: rgba(239, 68, 68, 0.18);
}
.app-dark .pct.down {
    color: #6ee7b7;
    background: rgba(16, 185, 129, 0.18);
}
.use {
    margin-left: auto;
    color: #7c3aed;
    font-weight: 600;
    background: none;
    border: 0;
    padding: 0.15rem 0.25rem;
    cursor: pointer;
}
.app-dark .use {
    color: #c4b5fd;
}
</style>
