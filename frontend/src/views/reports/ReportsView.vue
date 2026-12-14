<script setup>
import CatDot from '@/components/CatDot.vue';
import CountUp from '@/components/CountUp.vue';
import MonthPicker from '@/components/MonthPicker.vue';
import PriceChanges from '@/components/PriceChanges.vue';
import { useDarkMode } from '@/layout/useDarkMode';
import { apiService } from '@/service/api';
import { emojiOf, useCatalog } from '@/service/catalog';
import { currentMonth, money, monthName } from '@/utils/format';
import { computed, ref, watch } from 'vue';
import VueApexCharts from '@/components/LazyChart.vue';

const { catalog } = useCatalog();
const { dark } = useDarkMode();

const month = ref(currentMonth());
const months = ref(12);
const RANGES = [
    { label: '6 meses', value: 6 },
    { label: '12 meses', value: 12 },
    { label: '24 meses', value: 24 }
];
const data = ref(null);
const error = ref(null);
async function load() {
    error.value = null;
    try {
        data.value = await apiService.getEvolution({ month: month.value, months: months.value });
    } catch (err) {
        error.value = err.message;
    }
}
watch([month, months, () => catalog.version], load, { immediate: true });

const base = computed(() => data.value?.baseCurrency ?? 'ARS');
// Los gráficos arrancan en el primer mes con movimientos (sin meses vacíos al principio).
const start = computed(() => {
    const i = (data.value?.series ?? []).findIndex((s) => s.income || s.expense);
    return i < 0 ? 0 : i;
});
const shown = computed(() => ({
    months: data.value.months.slice(start.value),
    series: data.value.series.slice(start.value),
    byMonth: (c) => c.byMonth.slice(start.value)
}));
const short = (m) => {
    const [y, mm] = m.split('-');
    return `${monthName(`${y}-${mm}`).slice(0, 3)} ${y.slice(2)}`.replace(/^./, (c) => c.toUpperCase());
};
const compact = (v) => new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 }).format(v);
const axis = computed(() => {
    const muted = dark.value ? '#a1a1aa' : '#64748b';
    return {
        theme: { mode: dark.value ? 'dark' : 'light' },
        grid: { borderColor: dark.value ? '#3f3f46' : '#e2e8f0' },
        xaxis: { categories: data.value ? shown.value.months.map(short) : [], labels: { style: { colors: muted }, rotate: -45, hideOverlappingLabels: true } },
        yaxis: { labels: { style: { colors: muted }, formatter: compact } },
        legend: { labels: { colors: dark.value ? '#d4d4d8' : '#475569' } },
        tooltip: { y: { formatter: (v) => money(v, base.value) } },
        dataLabels: { enabled: false }
    };
});

const incomeExpense = computed(() => ({
    series: [
        { name: 'Ingresos', type: 'column', data: shown.value.series.map((s) => s.income) },
        { name: 'Gastos', type: 'column', data: shown.value.series.map((s) => s.expense) },
        { name: 'Ahorro', type: 'line', data: shown.value.series.map((s) => s.net) }
    ],
    options: {
        ...axis.value,
        chart: { type: 'line', background: 'transparent', fontFamily: 'inherit', toolbar: { show: false }, zoom: { enabled: false } },
        colors: ['#22c55e', '#f87171', '#7c3aed'],
        stroke: { width: [0, 0, 3], curve: 'smooth' },
        plotOptions: { bar: { columnWidth: '55%', borderRadius: 5, borderRadiusApplication: 'end' } }
    }
}));

// Categorías de gastos o de ingresos.
const catKind = ref('expense');
const CAT_KINDS = [
    { label: 'Gastos', value: 'expense' },
    { label: 'Ingresos', value: 'income' }
];
const catList = computed(() => (catKind.value === 'income' ? (data.value?.incomeCategories ?? []) : (data.value?.categories ?? [])));
const hasCats = computed(() => Boolean(data.value?.categories?.length || data.value?.incomeCategories?.length));
// En ingresos, que suba es bueno.
const changeTone = (c) => {
    const good = catKind.value === 'income' ? c.diff > 0 : c.diff < 0;
    return c.diff === 0 ? 'text-muted-color' : good ? 'text-green-600 dark:text-green-400' : 'text-red-500';
};

// Categorías mes a mes (las 6 más grandes del período, el resto agrupado).
const stacked = computed(() => {
    const cats = catList.value;
    const top = cats.slice(0, 6);
    const rest = cats.slice(6);
    const series = top.map((c) => ({ name: c.name, data: shown.value.byMonth(c) }));
    const colors = top.map((c) => c.color);
    if (rest.length) {
        series.push({ name: 'Otras', data: shown.value.months.map((_, i) => rest.reduce((s, c) => s + shown.value.byMonth(c)[i], 0)) });
        colors.push('#94a3b8');
    }
    return {
        series,
        options: {
            ...axis.value,
            chart: { type: 'bar', stacked: true, background: 'transparent', fontFamily: 'inherit', toolbar: { show: false } },
            colors,
            plotOptions: { bar: { columnWidth: '60%', borderRadius: 2 } }
        }
    };
});

function pct(cur, prev) {
    if (!prev) return null;
    return Math.round(((cur - prev) / prev) * 100);
}
const kpis = computed(() => {
    const d = data.value;
    if (!d) return [];
    return [
        { label: 'Gastos', icon: 'pi pi-arrow-up-right', chip: 'bg-red-100 text-red-600 dark:bg-red-500/15 dark:text-red-400', value: d.current.expense, prev: d.previous.expense, avg: d.average.expense, goodWhenDown: true },
        { label: 'Ingresos', icon: 'pi pi-arrow-down-left', chip: 'bg-green-100 text-green-600 dark:bg-green-500/15 dark:text-green-400', value: d.current.income, prev: d.previous.income, avg: d.average.income },
        { label: 'Ahorro', icon: 'pi pi-wallet', chip: 'bg-violet-100 text-violet-600 dark:bg-violet-500/15 dark:text-violet-300', value: d.current.net, prev: d.previous.net, avg: d.average.net, extra: d.savingsRate !== null ? `${d.savingsRate.toLocaleString('es-AR')}% de lo que entró` : null }
    ];
});
const tone = (k) => {
    const p = pct(k.value, k.prev);
    if (p === null || p === 0) return 'text-muted-color';
    const up = p > 0;
    return up !== Boolean(k.goodWhenDown) ? 'text-green-600 dark:text-green-400' : 'text-red-500';
};
const hasData = computed(() => data.value && data.value.series.some((s) => s.income || s.expense));
</script>

<template>
    <div class="flex flex-col gap-4">
        <div class="page-bar">
            <MonthPicker v-model="month" />
            <div class="page-actions">
                <SelectButton v-model="months" :options="RANGES" optionLabel="label" optionValue="value" :allowEmpty="false" size="small" />
            </div>
        </div>
        <Message v-if="error" severity="error">{{ error }}</Message>
        <Message v-if="data?.missingRates.length" severity="warn">
            No se pudo obtener la cotización de {{ data.missingRates.join(', ') }}: esos montos no se suman por ahora.
        </Message>

        <div v-if="!data" class="flex flex-col gap-4"><Skeleton height="7rem" /><Skeleton height="20rem" /></div>

        <Card v-else-if="!hasData">
            <template #content><p class="text-muted-color text-center py-8 m-0">Todavía no hay movimientos en este período.</p></template>
        </Card>

        <template v-else>
            <div class="kpi-row flex sm:grid sm:grid-cols-3 gap-3 sm:gap-4 overflow-x-auto snap-x snap-mandatory scroll-px-3 -mx-3 px-3 sm:mx-0 sm:px-0 sm:overflow-visible stagger">
                <Card v-for="k in kpis" :key="k.label" class="min-w-[78%] sm:min-w-0 snap-start">
                    <template #content>
                        <div class="flex items-center gap-2 text-muted-color font-medium">
                            <span class="icon-chip w-8! h-8!" :class="k.chip"><i :class="k.icon" class="text-sm" /></span>{{ k.label }}
                        </div>
                        <CountUp :value="k.value" :format="(v) => money(v, base)" class="block text-2xl font-bold mt-2" />
                        <div class="text-sm mt-1" :class="tone(k)">
                            <template v-if="pct(k.value, k.prev) !== null">{{ pct(k.value, k.prev) > 0 ? '▲' : pct(k.value, k.prev) < 0 ? '▼' : '' }} {{ Math.abs(pct(k.value, k.prev)) }}% vs. mes anterior</template>
                            <template v-else>Sin datos del mes anterior</template>
                        </div>
                        <div class="text-xs text-muted-color mt-1">Promedio: <span class="amount">{{ money(k.avg, base) }}</span><span v-if="k.extra"> · {{ k.extra }}</span></div>
                    </template>
                </Card>
            </div>

            <Card>
                <template #title>Ingresos y gastos</template>
                <template #content>
                    <VueApexCharts type="line" height="300" :options="incomeExpense.options" :series="incomeExpense.series" />
                </template>
            </Card>

            <div v-if="hasCats" class="flex items-center justify-between gap-3 flex-wrap">
                <h2 class="text-lg font-semibold m-0">Por categoría</h2>
                <SelectButton v-model="catKind" :options="CAT_KINDS" optionLabel="label" optionValue="value" :allowEmpty="false" size="small" class="cat-kind" />
            </div>

            <Card v-if="hasCats && !catList.length">
                <template #content>
                    <p class="text-muted-color m-0 text-center py-4">{{ catKind === 'income' ? 'No hay ingresos en este período.' : 'No hay gastos en este período.' }}</p>
                </template>
            </Card>

            <Card v-if="catList.length">
                <template #title>{{ catKind === 'income' ? 'Ingresos' : 'Gastos' }} por categoría</template>
                <template #content>
                    <VueApexCharts :key="catKind" type="bar" height="320" :options="stacked.options" :series="stacked.series" />
                </template>
            </Card>

            <Card v-if="catList.length" :pt="{ body: { class: 'p-0! pt-4!' } }" class="overflow-hidden">
                <template #title><span class="px-5">Este mes contra el anterior</span></template>
                <template #content>
                    <DataTable :value="catList" dataKey="name" size="small" class="edge-table">
                        <Column header="Categoría">
                            <template #body="{ data: c }">
                                <router-link :to="{ path: '/movimientos', query: { mes: month, categoria: c.categoryId ?? 'none', tipo: catKind === 'income' ? 'income' : undefined } }" class="flex items-center gap-2 no-underline text-color">
                                    <CatDot :color="c.color" :emoji="emojiOf(c.categoryId)" />{{ c.name }}
                                </router-link>
                            </template>
                        </Column>
                        <Column header="Este mes" headerClass="text-right" bodyClass="text-right amount" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                            <template #body="{ data: c }">{{ money(c.current, base) }}</template>
                        </Column>
                        <Column header="Anterior" headerClass="text-right hidden sm:table-cell" bodyClass="text-right amount hidden sm:table-cell text-muted-color" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                            <template #body="{ data: c }">{{ money(c.previous, base) }}</template>
                        </Column>
                        <Column header="Promedio" headerClass="text-right hidden md:table-cell" bodyClass="text-right amount hidden md:table-cell text-muted-color" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                            <template #body="{ data: c }">{{ money(c.average, base) }}</template>
                        </Column>
                        <Column header="Cambio" headerClass="text-right" bodyClass="text-right" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                            <template #body="{ data: c }">
                                <span v-if="c.diffPct !== null" class="text-sm whitespace-nowrap" :class="changeTone(c)">
                                    {{ c.diff > 0 ? '▲' : c.diff < 0 ? '▼' : '' }} {{ Math.abs(Math.round(c.diffPct)) }}%
                                </span>
                                <span v-else-if="c.current" class="text-sm text-muted-color">nuevo</span>
                            </template>
                        </Column>
                    </DataTable>
                </template>
            </Card>

            <PriceChanges />
        </template>
    </div>
</template>

<style scoped>
/* La tabla va de borde a borde de la tarjeta: primera y última columna con el mismo margen que el título. */
.edge-table :deep(:is(th, td):first-child) {
    padding-left: 1.25rem;
}
.edge-table :deep(:is(th, td):last-child) {
    padding-right: 1.25rem;
}
.kpi-row {
    scrollbar-width: none;
}
.kpi-row::-webkit-scrollbar {
    display: none;
}
</style>
