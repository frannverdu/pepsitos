<script setup>
import MonthPicker from '@/components/MonthPicker.vue';
import StatementTotals from '@/components/StatementTotals.vue';
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { currentMonth, money, monthName, shortDate, STATEMENT_STATUS } from '@/utils/format';
import { computed, ref, watch } from 'vue';
import VueApexCharts from 'vue3-apexcharts';
import { useRoute, useRouter } from 'vue-router';
import { useDarkMode } from '@/layout/useDarkMode';

const route = useRoute();
const router = useRouter();
const { catalog } = useCatalog();
const { dark } = useDarkMode();

const month = ref(route.query.mes ?? currentMonth());
const data = ref(null);
const error = ref(null);

async function load() {
    error.value = null;
    try {
        data.value = await apiService.getSummary(month.value);
    } catch (err) {
        error.value = err.message;
    }
}
watch([month, () => catalog.version], load, { immediate: true });
watch(month, (m) => router.replace({ query: { mes: m } }));

const empty = computed(() => !catalog.accounts.length && !catalog.cards.length);

const chart = computed(() => {
    const cats = data.value?.byCategory ?? [];
    // ApexCharts pinta con atributos SVG, que no aceptan variables CSS.
    const text = dark.value ? '#f4f4f5' : '#334155';
    const muted = dark.value ? '#a1a1aa' : '#64748b';
    return {
        series: cats.map((c) => c.total),
        options: {
            chart: { type: 'donut', background: 'transparent', fontFamily: 'inherit' },
            theme: { mode: dark.value ? 'dark' : 'light' },
            labels: cats.map((c) => c.name),
            colors: cats.map((c) => c.color),
            legend: { show: false },
            dataLabels: { enabled: false },
            stroke: { width: 2, colors: [dark.value ? '#18181b' : '#ffffff'] },
            tooltip: { y: { formatter: (v) => money(v, data.value.baseCurrency) } },
            plotOptions: {
                pie: {
                    donut: {
                        size: '68%',
                        labels: {
                            show: true,
                            name: { color: muted },
                            value: { color: text, fontWeight: 600, formatter: (v) => money(Number(v), data.value.baseCurrency) },
                            total: { show: true, label: 'Gastos', color: muted, formatter: () => money(data.value.expense, data.value.baseCurrency) }
                        }
                    }
                }
            }
        }
    };
});

const kpis = computed(() => {
    const d = data.value;
    if (!d) return [];
    const base = d.baseCurrency;
    const balance = d.income - d.expense;
    return [
        {
            label: 'Patrimonio',
            value: money(d.netWorth, base),
            hint: `Cuentas ${money(d.assets, base)}${d.investments ? ` + inversiones ${money(d.investments, base)}` : ''} − tarjetas ${money(d.cardDebt, base)}`,
            icon: 'pi pi-building-columns',
            color: 'text-primary',
            to: d.investments ? '/patrimonio' : null
        },
        { label: 'Ingresos del mes', value: money(d.income, base), icon: 'pi pi-arrow-down-left', color: 'text-green-500' },
        { label: 'Gastos del mes', value: money(d.expense, base), icon: 'pi pi-arrow-up-right', color: 'text-red-500' },
        { label: 'Balance del mes', value: money(balance, base), icon: 'pi pi-wave-pulse', color: balance >= 0 ? 'text-green-500' : 'text-red-500' }
    ];
});

// Detalle por subcategoría: se abre tocando la categoría.
const open = ref(null);
const hasDetail = (c) => c.children.length > 1 || (c.children[0] && c.children[0].name !== 'General');

const pendingStatement = (c) => ['closed', 'overdue'].includes(c.lastStatement.status);
</script>

<template>
    <div v-if="empty" class="flex justify-center">
        <Card class="max-w-xl">
            <template #title>Empezá por tus cuentas</template>
            <template #content>
                <p class="m-0 text-muted-color">
                    Cargá tus cuentas (banco, efectivo, billeteras, cuentas en dólares) y tus tarjetas de crédito con su día de cierre y vencimiento.
                </p>
            </template>
            <template #footer>
                <div class="flex gap-2">
                    <Button label="Agregar cuenta" icon="pi pi-wallet" @click="router.push({ path: '/cuentas', query: { nueva: 1 } })" />
                    <Button label="Agregar tarjeta" icon="pi pi-credit-card" severity="secondary" outlined @click="router.push({ path: '/tarjetas', query: { nueva: 1 } })" />
                </div>
            </template>
        </Card>
    </div>

    <div v-else class="flex flex-col gap-4">
        <MonthPicker v-model="month" />
        <Message v-if="error" severity="error">{{ error }}</Message>
        <Message v-if="data?.missingRates.length" severity="warn">
            Falta la cotización de {{ data.missingRates.join(', ') }} a {{ data.baseCurrency }}: esos montos no se suman en los totales.
            <router-link to="/ajustes?tab=rates" class="font-semibold">Cargar cotización</router-link>
        </Message>

        <div class="grid grid-cols-2 xl:grid-cols-4 gap-4">
            <template v-if="data">
                <Card v-for="k in kpis" :key="k.label" :class="{ 'cursor-pointer': k.to }" @click="k.to && router.push(k.to)">
                    <template #content>
                        <div class="flex items-start justify-between gap-2">
                            <span class="text-muted-color text-sm">{{ k.label }}</span>
                            <i :class="[k.icon, k.color]" />
                        </div>
                        <div class="text-xl md:text-2xl font-semibold amount mt-2" :class="k.label !== 'Patrimonio' ? k.color : ''">{{ k.value }}</div>
                        <small v-if="k.hint" class="text-muted-color block mt-1">{{ k.hint }}</small>
                    </template>
                </Card>
            </template>
            <Skeleton v-for="i in data ? 0 : 4" :key="i" height="7rem" />
        </div>

        <div class="grid grid-cols-1 xl:grid-cols-5 gap-4 items-start">
            <Card class="xl:col-span-3">
                <template #title>Gastos por categoría · <span class="capitalize">{{ monthName(month) }}</span></template>
                <template #content>
                    <p v-if="data && !data.byCategory.length" class="text-muted-color text-center py-8 m-0">No hay gastos este mes.</p>
                    <div v-else-if="data" class="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                        <VueApexCharts type="donut" height="280" :options="chart.options" :series="chart.series" />
                        <ul class="list-none p-0 m-0 flex flex-col gap-3">
                            <li v-for="c in data.byCategory" :key="c.categoryId ?? 'none'">
                                <button
                                    type="button"
                                    class="flex flex-col gap-1 w-full text-left border-0 bg-transparent text-color hover:bg-emphasis rounded-md p-1 -m-1 cursor-pointer"
                                    @click="hasDetail(c) ? (open = open === c.categoryId ? null : c.categoryId) : router.push({ path: '/movimientos', query: { mes: month, categoria: c.categoryId ?? undefined } })"
                                >
                                    <div class="flex justify-between gap-2 w-full">
                                        <span class="flex items-center gap-2">
                                            <span class="w-3 h-3 rounded-full" :style="{ background: c.color }" />{{ c.name }}
                                            <i v-if="hasDetail(c)" class="pi text-xs text-muted-color" :class="open === c.categoryId ? 'pi-chevron-up' : 'pi-chevron-down'" />
                                        </span>
                                        <span class="amount font-semibold">{{ money(c.total, data.baseCurrency) }}</span>
                                    </div>
                                    <ProgressBar :value="Math.round((c.total / data.expense) * 100)" :showValue="false" class="w-full" style="height: 0.4rem" :pt="{ value: { style: { background: c.color } } }" />
                                </button>
                                <ul v-if="open === c.categoryId" class="list-none pl-5 m-0 mt-2 flex flex-col gap-1 text-sm">
                                    <li v-for="sub in c.children" :key="sub.categoryId ?? 'none'">
                                        <router-link :to="{ path: '/movimientos', query: { mes: month, categoria: sub.categoryId ?? undefined } }" class="flex justify-between no-underline text-color hover:underline">
                                            <span class="text-muted-color">{{ sub.name }}</span>
                                            <span class="amount">{{ money(sub.total, data.baseCurrency) }} <span class="text-muted-color">· {{ Math.round((sub.total / c.total) * 100) }}%</span></span>
                                        </router-link>
                                    </li>
                                </ul>
                            </li>
                        </ul>
                    </div>
                    <Skeleton v-else height="16rem" />
                </template>
            </Card>

            <div class="xl:col-span-2 flex flex-col gap-4">
                <Card>
                    <template #title>Cuentas</template>
                    <template #content>
                        <ul class="list-none p-0 m-0 divide-y divide-surface-200 dark:divide-surface-700">
                            <li v-for="a in data?.accounts ?? []" :key="a.id">
                                <router-link :to="{ path: '/movimientos', query: { cuenta: a.id } }" class="flex justify-between items-center py-3 no-underline text-color">
                                    <span class="flex items-center gap-2"><span class="w-3 h-3 rounded-full" :style="{ background: a.color }" />{{ a.name }}</span>
                                    <span class="amount font-semibold" :class="{ 'text-red-500': a.balance < 0 }">{{ money(a.balance, a.currency) }}</span>
                                </router-link>
                            </li>
                        </ul>
                    </template>
                </Card>

                <Card>
                    <template #title>Tarjetas</template>
                    <template #content>
                        <p v-if="data && !data.cards.length" class="text-muted-color m-0">No hay tarjetas.</p>
                        <ul class="list-none p-0 m-0 divide-y divide-surface-200 dark:divide-surface-700">
                            <li v-for="c in data?.cards ?? []" :key="c.id">
                                <router-link :to="`/tarjetas/${c.id}`" class="flex flex-col gap-2 py-3 no-underline text-color">
                                    <div class="flex justify-between items-start gap-2">
                                        <span class="flex items-center gap-2"><i class="pi pi-credit-card" :style="{ color: c.color }" />{{ c.name }}</span>
                                        <span class="flex flex-col items-end">
                                            <small class="text-muted-color">Actual · cierra {{ shortDate(c.currentStatement.closingDate) }}</small>
                                            <StatementTotals :totals="c.currentStatement.totals" />
                                        </span>
                                    </div>
                                    <div v-if="pendingStatement(c)" class="flex justify-between items-center gap-2">
                                        <Tag :severity="STATEMENT_STATUS[c.lastStatement.status].severity" :value="`${STATEMENT_STATUS[c.lastStatement.status].label} · vence ${shortDate(c.lastStatement.dueDate)}`" />
                                        <StatementTotals :totals="c.lastStatement.totals" />
                                    </div>
                                </router-link>
                            </li>
                        </ul>
                    </template>
                </Card>
            </div>
        </div>
    </div>
</template>
