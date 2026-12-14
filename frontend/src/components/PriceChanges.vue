<script setup>
import CatDot from '@/components/CatDot.vue';
import { apiService } from '@/service/api';
import { emojiOf, useCatalog } from '@/service/catalog';
import { categoryLabel, money } from '@/utils/format';
import { computed, onMounted, ref } from 'vue';

// "Cuánto subió": gastos que se repiten (súper, servicios, suscripciones) y cuánto
// cambió lo que pagás contra hace unos meses.
const { catalog } = useCatalog();
const rows = ref([]);
const loaded = ref(false);
const all = ref(false);

onMounted(async () => {
    rows.value = await apiService.getPriceChanges().catch(() => []);
    loaded.value = true;
});

const shown = computed(() => (all.value ? rows.value : rows.value.slice(0, 6)));
// Mediana de lo que cambiaron los gastos en pesos que subieron o bajaron.
const median = computed(() => {
    const v = rows.value.filter((r) => r.currency === 'ARS').map((r) => r.pct).sort((a, b) => a - b);
    if (!v.length) return null;
    const m = Math.floor(v.length / 2);
    return Math.round((v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2) * 10) / 10;
});

function colorOf(id) {
    const c = catalog.categories.find((x) => x.id === id);
    if (!c) return null;
    return c.color ?? catalog.categories.find((x) => x.id === c.parentId)?.color ?? null;
}
const tone = (pct) => (Math.abs(pct) < 1 ? 'flat' : pct > 0 ? 'up' : 'down');
const pctText = (pct) => (Math.abs(pct) < 1 ? 'igual' : `${pct > 0 ? '▲' : '▼'} ${Math.abs(pct).toLocaleString('es-AR')}%`);

// Línea chica con el último precio de cada mes.
function spark(series) {
    const v = series.map((s) => s.amount);
    if (v.length < 2) return '';
    const min = Math.min(...v);
    const max = Math.max(...v);
    const w = 64;
    const h = 22;
    return v.map((x, i) => `${((i / (v.length - 1)) * w).toFixed(1)},${(max === min ? h / 2 : h - 2 - ((x - min) / (max - min)) * (h - 4)).toFixed(1)}`).join(' ');
}
</script>

<template>
    <Card v-if="loaded && rows.length" :pt="{ body: { class: 'p-0! pt-4!' } }" class="overflow-hidden">
        <template #title>
            <div class="px-5 flex items-center gap-2 flex-wrap">
                Cuánto subió
                <span v-if="median !== null" class="pct" :class="tone(median)">{{ median > 0 ? 'en general +' : 'en general ' }}{{ median.toLocaleString('es-AR') }}%</span>
            </div>
        </template>
        <template #subtitle><span class="px-5 block">Lo que pagás hoy por los gastos que se repiten, contra hace unos meses.</span></template>
        <template #content>
            <ul class="list">
                <li v-for="r in shown" :key="r.description + r.currency" class="item">
                    <CatDot :emoji="emojiOf(r.categoryId)" :color="colorOf(r.categoryId)" size="lg" />
                    <div class="min-w-0 flex-1">
                        <div class="font-medium truncate">{{ r.description }}</div>
                        <div class="text-xs text-muted-color line-clamp-2">
                            {{ categoryLabel(r.categoryName, r.categoryParentName) }} · hace {{ r.months }} {{ r.months === 1 ? 'mes' : 'meses' }} {{ money(r.then.amount, r.currency) }}
                        </div>
                    </div>
                    <svg v-if="r.series.length > 1" class="spark" viewBox="0 0 64 22" aria-hidden="true">
                        <polyline :points="spark(r.series)" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                    </svg>
                    <div class="text-right shrink-0">
                        <div class="font-semibold whitespace-nowrap">{{ money(r.last.amount, r.currency) }}</div>
                        <span class="pct" :class="tone(r.pct)">{{ pctText(r.pct) }}</span>
                    </div>
                </li>
            </ul>
            <button v-if="rows.length > 6" type="button" class="more" @click="all = !all">{{ all ? 'Ver menos' : `Ver los ${rows.length}` }}</button>
        </template>
    </Card>
</template>

<style scoped>
.list {
    list-style: none;
    margin: 0;
    padding: 0.25rem 0 0;
}
.item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.7rem 1.25rem;
    border-top: 1px solid var(--p-content-border-color);
}
.spark {
    width: 64px;
    height: 22px;
    color: #7c3aed;
    flex-shrink: 0;
}
.app-dark .spark {
    color: #a78bfa;
}
@media (max-width: 420px) {
    .spark {
        display: none;
    }
}
.pct {
    display: inline-block;
    font-size: 0.75rem;
    font-weight: 600;
    padding: 0.05rem 0.45rem;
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
.more {
    width: 100%;
    padding: 0.8rem;
    border: 0;
    border-top: 1px solid var(--p-content-border-color);
    background: none;
    color: #7c3aed;
    font-weight: 600;
    cursor: pointer;
}
.app-dark .more {
    color: #c4b5fd;
}
</style>
