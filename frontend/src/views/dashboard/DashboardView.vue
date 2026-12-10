<script setup>
import MonthPicker from '@/components/MonthPicker.vue';
import StatementTotals from '@/components/StatementTotals.vue';
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { useReminders } from '@/service/reminders';
import { categoryLabel, currentMonth, money, monthName, shortDate, STATEMENT_STATUS } from '@/utils/format';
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

const budgets = ref(null);
async function load() {
    error.value = null;
    try {
        const [summary, b] = await Promise.all([apiService.getSummary(month.value), apiService.getBudgets(month.value).catch(() => null)]);
        data.value = summary;
        budgets.value = b;
    } catch (err) {
        error.value = err.message;
    }
}

// Presupuestos: los más usados primero (el total aparte).
const BUDGET_COLORS = { ok: '#10b981', warn: '#f59e0b', over: '#ef4444' };
const topBudgets = computed(() => [...(budgets.value?.items ?? [])].sort((a, b) => b.pct - a.pct).slice(0, 5));

// Gastos para revisar (cobros duplicados, aumentos, gastos fuera de lo normal).
const { reminders, dismiss, iconOf } = useReminders();
const review = computed(() => reminders.items.filter((r) => r.type === 'anomaly'));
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

const hero = computed(() => {
    const d = data.value;
    if (!d) return null;
    const base = d.baseCurrency;
    const balance = d.income - d.expense;
    return {
        netWorth: money(d.netWorth, base),
        hint: `Cuentas ${money(d.assets, base)}${d.investments ? ` + inversiones ${money(d.investments, base)}` : ''} − tarjetas ${money(d.cardDebt, base)}`,
        to: d.investments ? '/patrimonio' : null,
        stats: [
            { label: 'Ingresos', value: money(d.income, base), icon: 'pi pi-arrow-down-left' },
            { label: 'Gastos', value: money(d.expense, base), icon: 'pi pi-arrow-up-right' },
            { label: 'Balance', value: money(balance, base), icon: balance >= 0 ? 'pi pi-face-smile' : 'pi pi-exclamation-circle' }
        ],
        // Qué parte de lo que entró ya se gastó.
        spentPct: d.income > 0 ? Math.min(Math.round((d.expense / d.income) * 100), 999) : null
    };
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

        <section v-if="hero" class="hero-card text-white" :class="{ 'cursor-pointer': hero.to }" @click="hero.to && router.push(hero.to)">
            <div class="relative z-1 flex flex-col gap-5">
                <div class="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <div class="text-white/75 font-medium flex items-center gap-2"><i class="pi pi-sparkles" />Patrimonio</div>
                        <div class="text-4xl sm:text-5xl font-extrabold tracking-tight amount mt-1">{{ hero.netWorth }}</div>
                        <small class="text-white/70 block mt-1">{{ hero.hint }}</small>
                    </div>
                    <div v-if="hero.spentPct !== null" class="spent-pill">
                        <b class="text-lg sm:text-2xl">{{ hero.spentPct }}%</b>
                        <span class="text-white/80 text-xs sm:text-sm leading-tight">gastado de<br class="hidden sm:block" /> lo que entró</span>
                    </div>
                </div>
                <div class="grid grid-cols-3 gap-2 sm:gap-3">
                    <div v-for="s in hero.stats" :key="s.label" class="hero-stat">
                        <span class="flex items-center gap-1.5 text-white/75 text-xs sm:text-sm"><i :class="s.icon" class="text-xs" />{{ s.label }}</span>
                        <span class="block font-bold text-[0.8rem] sm:text-lg amount mt-0.5 truncate">{{ s.value }}</span>
                    </div>
                </div>
            </div>
            <div class="hero-blob hero-blob-1" />
            <div class="hero-blob hero-blob-2" />
        </section>
        <Skeleton v-else height="12rem" border-radius="24px" />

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
                <Card v-if="review.length">
                    <template #title>
                        <span class="flex items-center gap-2"><i class="pi pi-eye text-orange-500" />Para revisar</span>
                    </template>
                    <template #content>
                        <ul class="list-none p-0 m-0 divide-y divide-surface-200 dark:divide-surface-700">
                            <li v-for="r in review" :key="r.id" class="flex items-start gap-2 py-2">
                                <i class="mt-1" :class="[iconOf(r), r.level === 'warn' ? 'text-orange-500' : 'text-muted-color']" />
                                <router-link :to="r.link" class="flex-1 min-w-0 no-underline text-color">
                                    <span class="block font-medium">{{ r.title }}</span>
                                    <span class="block text-sm text-muted-color">{{ r.detail }}</span>
                                </router-link>
                                <span v-for="a in r.amounts" :key="a.currency" class="amount text-sm">{{ money(a.amount, a.currency) }}</span>
                                <Button icon="pi pi-check" text rounded size="small" severity="secondary" aria-label="Está bien" v-tooltip.left="'Está bien, no avisar más'" @click="dismiss(r)" />
                            </li>
                        </ul>
                    </template>
                </Card>

                <Card v-if="budgets">
                    <template #title>
                        <span class="flex items-center justify-between gap-2">
                            Presupuestos
                            <router-link :to="{ path: '/presupuestos', query: { mes: month } }" class="text-sm font-normal">{{ budgets.items.length ? 'Ver todos' : 'Armar' }}</router-link>
                        </span>
                    </template>
                    <template #content>
                        <p v-if="!budgets.items.length" class="text-muted-color m-0 text-sm">Poné un tope por mes para cada categoría y te avisamos cuando estés cerca.</p>
                        <ul v-else class="list-none p-0 m-0 flex flex-col gap-3">
                            <li v-for="b in topBudgets" :key="b.id">
                                <router-link :to="{ path: '/presupuestos', query: { mes: month } }" class="flex flex-col gap-1 no-underline text-color">
                                    <div class="flex justify-between gap-2 text-sm">
                                        <span class="truncate">{{ b.categoryId ? categoryLabel(b.name, b.parentName) : b.name }}</span>
                                        <span class="amount shrink-0" :class="{ 'text-red-500': b.status === 'over' }">{{ money(b.spent, budgets.baseCurrency) }} <span class="text-muted-color">/ {{ money(b.amount, budgets.baseCurrency) }}</span></span>
                                    </div>
                                    <ProgressBar :value="Math.min(b.pct, 100)" :showValue="false" style="height: 0.4rem" :pt="{ value: { style: { background: BUDGET_COLORS[b.status] } } }" />
                                </router-link>
                            </li>
                        </ul>
                    </template>
                </Card>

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

<style scoped>
.hero-card {
    position: relative;
    overflow: hidden;
    border-radius: 1.5rem;
    padding: 1.5rem;
    background: var(--brand-gradient);
    box-shadow: 0 20px 40px -20px rgb(124 58 237 / 0.6);
}
@media (min-width: 640px) {
    .hero-card {
        padding: 1.75rem 2rem;
    }
}
.hero-stat {
    background: rgb(255 255 255 / 0.14);
    border: 1px solid rgb(255 255 255 / 0.2);
    border-radius: 1rem;
    padding: 0.65rem 0.8rem;
    min-width: 0;
}
.spent-pill {
    display: flex;
    align-items: center;
    gap: 0.6rem;
    padding: 0.45rem 0.85rem;
    border-radius: 999px;
    background: rgb(255 255 255 / 0.16);
    border: 1px solid rgb(255 255 255 / 0.22);
}
@media (max-width: 639px) {
    .hero-stat {
        padding: 0.55rem 0.6rem;
    }
}
.hero-blob {
    position: absolute;
    border-radius: 999px;
    filter: blur(50px);
    pointer-events: none;
}
.hero-blob-1 {
    width: 16rem;
    height: 16rem;
    right: -4rem;
    top: -6rem;
    background: #f472b6;
    opacity: 0.6;
}
.hero-blob-2 {
    width: 12rem;
    height: 12rem;
    left: 30%;
    bottom: -8rem;
    background: #fbbf24;
    opacity: 0.3;
}
</style>
