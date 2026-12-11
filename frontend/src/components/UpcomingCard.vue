<script setup>
import { apiService } from '@/service/api';
import { daysFromToday, money, monthName, shortDate, shortMoney } from '@/utils/format';
import { computed, onMounted, ref } from 'vue';

// Lo que viene: cuánto vas a pagar de tarjetas en los próximos meses (resúmenes
// y cuotas ya cargadas), con el detalle del mes que se toca.
const props = defineProps({
    // Moneda de las barras; las otras se muestran como texto.
    currency: { type: String, default: null }
});

const data = ref(null);
const selected = ref(null);

onMounted(async () => {
    data.value = await apiService.getUpcoming().catch(() => null);
    selected.value = data.value?.months.find((m) => m.cards.length)?.month ?? null;
});

// Sin moneda: la que más aparece en lo que viene.
const cur = computed(() => {
    if (props.currency) return props.currency;
    const count = {};
    for (const m of data.value?.months ?? []) for (const c of Object.keys(m.totals)) count[c] = (count[c] ?? 0) + 1;
    return Object.entries(count).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'ARS';
});
const hasData = computed(() => Boolean(data.value?.months.some((m) => m.cards.length)));
const max = computed(() => Math.max(1, ...(data.value?.months ?? []).map((m) => m.totals[cur.value] ?? 0)));
const current = computed(() => data.value?.months.find((m) => m.month === selected.value) ?? null);
const others = (totals) => Object.entries(totals).filter(([c]) => c !== cur.value);
const short = (ym) => monthName(ym).slice(0, 3);

const next = computed(() => {
    const n = data.value?.next;
    if (!n) return null;
    const days = daysFromToday(n.dueDate);
    const when = days < 0 ? (n.count > 1 ? `· ${n.count} vencidos` : 'está vencida') : days === 0 ? 'vence hoy' : days === 1 ? 'vence mañana' : `vence en ${days} días`;
    return { ...n, when, level: days < 0 ? 'danger' : days <= 3 ? 'warn' : 'ok' };
});
</script>

<template>
    <Card v-if="hasData">
        <template #title>
            <div class="flex items-center justify-between gap-2">
                <span>Lo que viene</span>
                <small class="text-muted-color text-sm font-normal">Tarjetas y cuotas</small>
            </div>
        </template>
        <template #content>
            <router-link v-if="next" :to="`/tarjetas/${next.id}/${next.statementMonth}`" class="next-due no-underline" :class="next.level">
                <i class="pi pi-calendar-clock" />
                <span class="flex-1 min-w-0 truncate"><b>{{ next.name }}</b> {{ next.when }}</span>
                <span class="amount font-semibold">{{ money(next.amounts[cur] ?? Object.values(next.amounts)[0], next.amounts[cur] ? cur : Object.keys(next.amounts)[0]) }}</span>
            </router-link>

            <div class="bars" role="tablist" aria-label="Meses">
                <button
                    v-for="m in data.months"
                    :key="m.month"
                    type="button"
                    role="tab"
                    class="bar-col"
                    :class="{ on: m.month === selected }"
                    :aria-selected="m.month === selected"
                    @click="selected = m.month"
                >
                    <small class="bar-value amount">{{ m.totals[cur] ? shortMoney(m.totals[cur], cur) : '' }}</small>
                    <span class="bar-wrap"><span class="bar" :style="{ height: `${Math.max(m.cards.length ? 6 : 2, ((m.totals[cur] ?? 0) / max) * 100)}%` }" /></span>
                    <small class="capitalize">{{ short(m.month) }}</small>
                </button>
            </div>

            <div v-if="current" class="flex flex-col gap-3 mt-4">
                <div v-if="!current.cards.length" class="text-muted-color text-sm text-center py-2">Nada para pagar en {{ monthName(current.month).split(' ')[0] }} 🙌</div>
                <template v-else>
                    <div class="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span class="text-muted-color text-sm capitalize">{{ monthName(current.month).split(' ')[0] }}:</span>
                        <b class="amount text-xl">{{ money(current.totals[cur] ?? 0, cur) }}</b>
                        <span v-for="[c, v] in others(current.totals)" :key="c" class="amount text-sm text-muted-color">+ {{ money(v, c) }}</span>
                    </div>
                    <div v-if="Object.keys(current.installments).length || current.ending" class="flex flex-wrap gap-2">
                        <span v-for="(v, c) in current.installments" :key="c" class="mini-pill"><i class="pi pi-clone" />{{ money(v, c) }} en cuotas</span>
                        <span v-if="current.ending" class="mini-pill done">🎉 Terminás {{ current.ending === 1 ? '1 compra en cuotas' : `${current.ending} compras en cuotas` }}</span>
                    </div>
                    <ul class="list-none p-0 m-0 flex flex-col gap-1">
                        <li v-for="c in current.cards" :key="`${c.id}-${c.statementMonth}`">
                            <router-link :to="`/tarjetas/${c.id}/${c.statementMonth}`" class="row-link">
                                <span class="w-2.5 h-6 rounded-full shrink-0" :style="{ background: c.color || '#7c3aed' }" />
                                <span class="flex-1 min-w-0">
                                    <span class="block truncate font-medium">{{ c.name }}</span>
                                    <small class="text-muted-color">{{ c.status === 'overdue' && c.count > 1 ? `${c.count} resúmenes vencidos` : `${c.status === 'overdue' ? 'Vencido' : 'Vence'} el ${shortDate(c.dueDate)}` }}{{ c.status === 'open' ? ' · todavía abierto' : c.status === 'future' ? ' · cuotas' : '' }}</small>
                                </span>
                                <span class="text-right">
                                    <span v-for="(v, cur) in c.amounts" :key="cur" class="amount block font-semibold text-sm">{{ money(v, cur) }}</span>
                                </span>
                            </router-link>
                        </li>
                    </ul>
                </template>
            </div>
        </template>
    </Card>
</template>

<style scoped>
.next-due {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.6rem 0.8rem;
    border-radius: 0.9rem;
    margin-bottom: 1rem;
    font-size: 0.9rem;
    color: var(--p-text-color);
    background: color-mix(in srgb, #22c55e 12%, transparent);
}
.next-due i {
    color: #16a34a;
}
.next-due.warn {
    background: color-mix(in srgb, #f59e0b 16%, transparent);
}
.next-due.warn i {
    color: #d97706;
}
.next-due.danger {
    background: color-mix(in srgb, #ef4444 14%, transparent);
}
.next-due.danger i {
    color: #dc2626;
}
.bars {
    display: grid;
    grid-template-columns: repeat(6, 1fr);
    gap: 0.4rem;
    height: 8.5rem;
}
.bar-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
    border: 0;
    background: transparent;
    color: var(--p-text-muted-color);
    cursor: pointer;
    padding: 0.25rem 0;
    border-radius: 0.75rem;
    transition: background 0.15s ease;
}
.bar-col:hover {
    background: var(--p-content-hover-background);
}
.bar-value {
    font-size: 0.65rem;
    min-height: 0.9rem;
    white-space: nowrap;
}
.bar-wrap {
    flex: 1;
    width: 60%;
    max-width: 2.25rem;
    display: flex;
    align-items: flex-end;
}
.bar {
    width: 100%;
    border-radius: 0.45rem;
    background: color-mix(in srgb, var(--p-primary-color) 30%, transparent);
    transform-origin: bottom;
    animation: grow-up 0.6s cubic-bezier(0.22, 1, 0.36, 1) both;
    transition: background 0.2s ease;
}
.bar-col:nth-child(2) .bar { animation-delay: 0.05s; }
.bar-col:nth-child(3) .bar { animation-delay: 0.1s; }
.bar-col:nth-child(4) .bar { animation-delay: 0.15s; }
.bar-col:nth-child(5) .bar { animation-delay: 0.2s; }
.bar-col:nth-child(6) .bar { animation-delay: 0.25s; }
.bar-col.on {
    color: var(--p-primary-color);
    font-weight: 700;
}
.bar-col.on .bar {
    background: var(--p-primary-color);
}
@keyframes grow-up {
    from {
        transform: scaleY(0);
    }
}
.mini-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    padding: 0.25rem 0.6rem;
    border-radius: 999px;
    font-size: 0.78rem;
    background: var(--p-surface-100);
    color: var(--p-text-color);
}
.mini-pill i {
    font-size: 0.7rem;
    color: var(--p-primary-color);
}
.app-dark .mini-pill {
    background: var(--p-surface-800);
}
.mini-pill.done {
    background: color-mix(in srgb, #fbbf24 22%, transparent);
}
@media (prefers-reduced-motion: reduce) {
    .bar {
        animation: none;
    }
}
</style>
