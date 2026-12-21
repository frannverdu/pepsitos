<script setup>
import MonthPicker from '@/components/MonthPicker.vue';
import StatementTotals from '@/components/StatementTotals.vue';
import Spot from '@/components/art/Spot.vue';
import StartGuide from '@/components/StartGuide.vue';
import UpcomingCard from '@/components/UpcomingCard.vue';
import CatDot from '@/components/CatDot.vue';
import CountUp from '@/components/CountUp.vue';
import Confetti from '@/components/art/Confetti.vue';
import TrophyArt from '@/components/art/TrophyArt.vue';
import WalletArt from '@/components/art/WalletArt.vue';
import CoinsArt from '@/components/art/CoinsArt.vue';
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { emojiOf, useCatalog } from '@/service/catalog';
import { useReminders } from '@/service/reminders';
import { accountType, addMonths, categoryLabel, currentMonth, money, monthName, shortDate, STATEMENT_STATUS } from '@/utils/format';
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

// Saludo según la hora.
const { user } = useAuthStore();
const greeting = computed(() => {
    const h = new Date().getHours();
    const hi = h < 6 ? 'Buenas noches' : h < 13 ? 'Buen día' : h < 20 ? 'Buenas tardes' : 'Buenas noches';
    const first = (user.value?.name ?? '').split(' ')[0];
    return first ? `${hi}, ${first} 👋` : `${hi} 👋`;
});
const lastMonth = addMonths(currentMonth(), -1);
const lastMonthName = monthName(lastMonth).split(' ')[0].toLowerCase();
// Del 1 al 7 se muestran grandes los logros del mes anterior (hasta que se ocultan).
const AWARDS_KEY = `pepsitos_logros_${lastMonth}`;
const awards = ref(null);
const awardsHidden = ref(localStorage.getItem(AWARDS_KEY) === '1');
if (new Date().getDate() <= 7 && !awardsHidden.value) {
    apiService
        .getMonthly(lastMonth)
        .then((m) => (awards.value = m.hasData ? m : null))
        .catch(() => {});
}
const showAwards = computed(() => Boolean(awards.value) && !awardsHidden.value);
function hideAwards() {
    localStorage.setItem(AWARDS_KEY, '1');
    awardsHidden.value = true;
}
const today = new Date().toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });

const empty = computed(() => !catalog.accounts.length && !catalog.cards.length);

// Torta y lista por categoría: gastos o ingresos, con el mismo formato.
const catView = ref('expense');
const CAT_VIEWS = [
    { label: 'Gastos', value: 'expense' },
    { label: 'Ingresos', value: 'income' }
];
const cats = computed(() => (catView.value === 'income' ? data.value?.incomeByCategory : data.value?.byCategory) ?? []);
const catsTotal = computed(() => (catView.value === 'income' ? data.value?.income : data.value?.expense) ?? 0);

const chart = computed(() => {
    // ApexCharts pinta con atributos SVG, que no aceptan variables CSS.
    const text = dark.value ? '#f4f4f5' : '#334155';
    const muted = dark.value ? '#a1a1aa' : '#64748b';
    return {
        series: cats.value.map((c) => c.total),
        options: {
            chart: { type: 'donut', background: 'transparent', fontFamily: 'inherit' },
            theme: { mode: dark.value ? 'dark' : 'light' },
            labels: cats.value.map((c) => c.name),
            colors: cats.value.map((c) => c.color),
            legend: { show: false },
            dataLabels: { enabled: false },
            stroke: { width: 2, colors: [dark.value ? '#1a1626' : '#ffffff'] },
            tooltip: { y: { formatter: (v) => money(v, data.value.baseCurrency) } },
            plotOptions: {
                pie: {
                    donut: {
                        size: '68%',
                        labels: {
                            show: true,
                            name: { color: muted },
                            value: { color: text, fontWeight: 600, formatter: (v) => money(Number(v), data.value.baseCurrency) },
                            total: { show: true, label: catView.value === 'income' ? 'Ingresos' : 'Gastos', color: muted, formatter: () => money(catsTotal.value, data.value.baseCurrency) }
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
        netWorth: d.netWorth,
        fmt: (v) => money(v, base),
        hint: 'En tus cuentas',
        // Lo que no está en el saldo: deuda de tarjetas y préstamos.
        extras: [
            d.cardDebt > 0 ? { icon: 'pi pi-credit-card', text: `Tarjetas ${money(d.cardDebt, base)}`, to: '/tarjetas' } : null,
            d.loans?.owedToMe > 0 ? { icon: 'pi pi-arrow-down-left', text: `Te deben ${money(d.loans.owedToMe, base)}`, to: '/prestamos' } : null,
            d.loans?.iOwe > 0 ? { icon: 'pi pi-arrow-up-right', text: `Debés ${money(d.loans.iOwe, base)}`, to: '/prestamos' } : null
        ].filter(Boolean),
        to: null,
        stats: [
            { label: 'Ingresos', value: d.income, icon: 'pi pi-arrow-down-left' },
            { label: 'Gastos', value: d.expense, icon: 'pi pi-arrow-up-right' },
            { label: 'Balance', value: balance, icon: balance >= 0 ? 'pi pi-face-smile' : 'pi pi-exclamation-circle' }
        ],
        // Qué parte de lo que entró ya se gastó.
        spentPct: d.income > 0 ? Math.min(Math.round((d.expense / d.income) * 100), 999) : null
    };
});

// Detalle por subcategoría: se abre tocando la categoría.
const open = ref(null);
watch(catView, () => (open.value = null));
// "Sin categoría" no tiene id: se usa 'none' (también es el filtro de Movimientos).
const catKey = (c) => c.categoryId ?? 'none';
const hasDetail = (c) => c.children.length > 1 || (c.children[0] && c.children[0].name !== 'General');

const pendingStatement = (c) => ['closed', 'overdue'].includes(c.lastStatement.status);
</script>

<template>
    <div v-if="empty" class="flex justify-center pt-2">
        <div class="max-w-xl w-full flex flex-col gap-4">
            <section class="welcome pop-in">
                <WalletArt class="welcome-art float" />
                <div class="relative z-1 pr-24">
                    <b class="block text-2xl tracking-tight">¡Bienvenido a Pepsitos! 👋</b>
                    <p class="m-0 mt-1 text-white/85">Seguí estos pasos y en un par de minutos tenés todo listo.</p>
                </div>
            </section>
            <StartGuide />
        </div>
    </div>

    <div v-else class="flex flex-col gap-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
                <div class="text-lg font-bold">{{ greeting }}</div>
                <div class="text-sm text-muted-color first-letter:uppercase">{{ today }}</div>
            </div>
            <MonthPicker v-model="month" />
        </div>
        <Message v-if="error" severity="error">{{ error }}</Message>
        <Message v-if="data?.missingRates.length" severity="warn">
            No se pudo obtener la cotización de {{ data.missingRates.join(', ') }} a {{ data.baseCurrency }}: esos montos no se suman en los totales por ahora.
        </Message>

        <section v-if="hero" class="hero-card pop-in text-white" :class="{ 'cursor-pointer': hero.to }" @click="hero.to && router.push(hero.to)">
            <div class="relative z-1 flex flex-col gap-5">
                <div class="pr-24 sm:pr-48">
                    <div class="text-white/80 font-medium">Saldo</div>
                    <CountUp :value="hero.netWorth" :format="hero.fmt" class="block text-4xl sm:text-5xl font-extrabold tracking-tight mt-1" />
                    <small class="text-white/75 block mt-1">{{ hero.hint }}</small>
                    <div v-if="hero.extras?.length" class="flex flex-wrap gap-x-3 gap-y-1 mt-1">
                        <RouterLink v-for="x in hero.extras" :key="x.text" :to="x.to" class="hero-extra amount"><i :class="x.icon" />{{ x.text }}</RouterLink>
                    </div>
                    <div v-if="hero.spentPct !== null" class="spent-pill mt-3">
                        <b>{{ hero.spentPct }}%</b>
                        <span>gastado de lo que entró</span>
                    </div>
                </div>
                <div class="grid grid-cols-3 gap-2 sm:gap-3">
                    <div v-for="s in hero.stats" :key="s.label" class="hero-stat">
                        <span class="flex items-center gap-1.5 text-white/75 text-xs sm:text-sm"><i :class="s.icon" class="text-xs" />{{ s.label }}</span>
                        <CountUp :value="s.value" :format="hero.fmt" class="block font-bold text-[0.8rem] sm:text-lg mt-0.5 truncate" />
                    </div>
                </div>
            </div>
            <CoinsArt class="hero-art float" />
        </section>
        <Skeleton v-else height="12rem" border-radius="24px" />

        <StartGuide />

        <!-- Los primeros días del mes: los logros del mes que terminó -->
        <section v-if="showAwards" class="awards pop-in">
            <TrophyArt class="awards-art float" />
            <Confetti v-if="awards.unlocked" />
            <div class="relative z-1 flex flex-col gap-3">
                <div class="pr-20 sm:pr-0">
                    <div class="text-white/75 text-sm font-medium">¡Terminó {{ lastMonthName }}!</div>
                    <div class="text-xl sm:text-2xl font-extrabold tracking-tight">
                        <template v-if="awards.unlocked">Sacaste {{ awards.unlocked }} de {{ awards.achievements.length }} logros 🏆</template>
                        <template v-else>Mirá cómo te fue en el mes</template>
                    </div>
                </div>
                <div v-if="awards.unlocked" class="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1 medals">
                    <div v-for="(a, i) in awards.achievements.filter((x) => x.unlocked)" :key="a.id" class="mini-medal" :style="{ animationDelay: `${0.15 + i * 0.08}s` }">
                        <span class="disc"><i :class="a.icon" /></span>
                        <small>{{ a.title }}</small>
                    </div>
                </div>
                <div class="flex flex-wrap gap-2">
                    <Button label="Ver tu mes" icon="pi pi-arrow-right" iconPos="right" class="awards-btn" @click="router.push({ path: '/mi-mes', query: { mes: lastMonth } })" />
                    <Button label="Después" text class="text-white/80!" @click="hideAwards" />
                </div>
            </div>
        </section>

        <div class="grid grid-cols-1 xl:grid-cols-5 gap-4 items-start">
            <div class="xl:col-span-3 flex flex-col gap-4 stagger">
                <Card>
                    <template #title>
                        <span class="flex flex-wrap items-center justify-between gap-2">
                            <span>{{ catView === 'income' ? 'Ingresos' : 'Gastos' }} por categoría · <span class="capitalize">{{ monthName(month) }}</span></span>
                            <SelectButton v-model="catView" :options="CAT_VIEWS" optionLabel="label" optionValue="value" :allowEmpty="false" size="small" />
                        </span>
                    </template>
                    <template #content>
                        <div v-if="data && !cats.length" class="text-muted-color text-center py-6 flex flex-col items-center gap-2"><Spot name="list" />No hay {{ catView === 'income' ? 'ingresos' : 'gastos' }} este mes.</div>
                        <div v-else-if="data" class="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                            <VueApexCharts :key="catView" type="donut" height="280" :options="chart.options" :series="chart.series" />
                            <ul class="list-none p-0 m-0 flex flex-col gap-3">
                                <li v-for="c in cats" :key="c.categoryId ?? 'none'">
                                    <button
                                        type="button"
                                        class="flex flex-col gap-1 w-full text-left border-0 bg-transparent text-color hover:bg-emphasis rounded-md p-1 -m-1 cursor-pointer"
                                        @click="hasDetail(c) ? (open = open === catKey(c) ? null : catKey(c)) : router.push({ path: '/movimientos', query: { mes: month, categoria: catKey(c) } })"
                                    >
                                        <div class="flex justify-between gap-2 w-full">
                                            <span class="flex items-center gap-2">
                                                <CatDot :color="c.color" :emoji="emojiOf(c.categoryId)" />{{ c.name }}
                                                <i v-if="hasDetail(c)" class="pi text-xs text-muted-color" :class="open === catKey(c) ? 'pi-chevron-up' : 'pi-chevron-down'" />
                                            </span>
                                            <span class="amount font-semibold">{{ money(c.total, data.baseCurrency) }}</span>
                                        </div>
                                        <ProgressBar :value="catsTotal > 0 ? Math.round((c.total / catsTotal) * 100) : 0" :showValue="false" class="w-full" style="height: 0.4rem" :pt="{ value: { style: { background: c.color } } }" />
                                    </button>
                                    <ul v-if="open === catKey(c)" class="list-none pl-5 m-0 mt-2 flex flex-col gap-1 text-sm">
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
                <Card>
                    <template #title>
                        <span class="flex items-center justify-between gap-2">Cuentas <router-link to="/cuentas" class="text-sm font-normal no-underline text-primary">Ver todas</router-link></span>
                    </template>
                    <template #content>
                        <ul class="list-none p-0 m-0 grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <li v-for="a in data?.accounts ?? []" :key="a.id">
                                <router-link :to="{ path: '/movimientos', query: { cuenta: a.id } }" class="row-link">
                                    <span class="icon-chip text-white" :style="{ background: a.color }"><i :class="accountType(a.type).icon" /></span>
                                    <span class="flex-1 min-w-0 truncate font-medium">{{ a.name }}</span>
                                    <span class="amount font-semibold" :class="{ 'text-red-500': a.balance < 0 }">{{ money(a.balance, a.currency) }}</span>
                                </router-link>
                            </li>
                        </ul>
                    </template>
                </Card>
                <Card>
                    <template #title>
                        <span class="flex items-center justify-between gap-2">Tarjetas <router-link to="/tarjetas" class="text-sm font-normal no-underline text-primary">Ver todas</router-link></span>
                    </template>
                    <template #content>
                        <p v-if="data && !data.cards.length" class="text-muted-color m-0">No hay tarjetas.</p>
                        <ul class="list-none p-0 m-0 grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <li v-for="c in data?.cards ?? []" :key="c.id">
                                <router-link :to="`/tarjetas/${c.id}`" class="row-link items-start!">
                                    <span class="icon-chip text-white" :style="{ background: c.color }"><i class="pi pi-credit-card" /></span>
                                    <span class="flex-1 min-w-0">
                                        <span class="block font-medium truncate">{{ c.name }}</span>
                                        <small class="text-muted-color">Cierra {{ shortDate(c.currentStatement.closingDate) }}</small>
                                        <Tag
                                            v-if="pendingStatement(c)"
                                            class="mt-1 block! w-fit text-xs!"
                                            :severity="STATEMENT_STATUS[c.lastStatement.status].severity"
                                            :value="`${STATEMENT_STATUS[c.lastStatement.status].label} ${shortDate(c.lastStatement.dueDate)}`"
                                        />
                                    </span>
                                    <span class="flex flex-col items-end gap-1">
                                        <StatementTotals :totals="c.currentStatement.totals" />
                                        <StatementTotals v-if="pendingStatement(c)" :totals="c.lastStatement.totals" class="text-sm text-muted-color" />
                                    </span>
                                </router-link>
                            </li>
                        </ul>
                    </template>
                </Card>
            </div>

            <div class="xl:col-span-2 flex flex-col gap-4 stagger">
                <router-link v-if="!showAwards" :to="{ path: '/mi-mes', query: { mes: lastMonth } }" class="month-banner">
                    <TrophyArt class="w-16 shrink-0" />
                    <span class="flex-1 min-w-0">
                        <b class="block">¿Cómo te fue en {{ lastMonthName }}?</b>
                        <small class="text-white/80">Mirá tus números y los logros del mes</small>
                    </span>
                    <i class="pi pi-chevron-right" />
                </router-link>

                <UpcomingCard v-if="catalog.cards.length" :currency="data?.baseCurrency" />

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
                                        <span class="flex items-center gap-2 min-w-0"><CatDot v-if="b.categoryId" :color="b.color" :emoji="emojiOf(b.categoryId)" /><span class="truncate">{{ b.categoryId ? categoryLabel(b.name, b.parentName) : b.name }}</span></span>
                                        <span class="amount shrink-0" :class="{ 'text-red-500': b.status === 'over' }">{{ money(b.spent, budgets.baseCurrency) }} <span class="text-muted-color">/ {{ money(b.amount, budgets.baseCurrency) }}</span></span>
                                    </div>
                                    <ProgressBar :value="Math.min(b.pct, 100)" :showValue="false" style="height: 0.4rem" :pt="{ value: { style: { background: BUDGET_COLORS[b.status] } } }" />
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
    background: #7c3aed;
}
@media (min-width: 640px) {
    .hero-card {
        padding: 1.75rem 2rem;
    }
}
.hero-stat {
    background: #6d28d9;
    border-radius: 1rem;
    padding: 0.65rem 0.8rem;
    min-width: 0;
}
.spent-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.45rem;
    padding: 0.3rem 0.75rem;
    border-radius: 999px;
    background: #fbbf24;
    color: #451a03;
    font-size: 0.85rem;
}
@media (max-width: 639px) {
    .hero-stat {
        padding: 0.55rem 0.6rem;
    }
}
.awards {
    position: relative;
    overflow: hidden;
    border-radius: 1.5rem;
    padding: 1.25rem 1.5rem;
    background: #4c1d95;
    color: #fff;
}
.awards-art {
    position: absolute;
    right: 0.75rem;
    top: 0.75rem;
    width: 7rem;
}
@media (min-width: 640px) {
    .awards-art {
        width: 9rem;
        top: 50%;
        margin-top: -4.5rem;
        right: 1.5rem;
    }
    .awards > div {
        padding-right: 10rem;
    }
}
.medals {
    scrollbar-width: none;
}
.mini-medal {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
    min-width: 4.75rem;
    text-align: center;
    animation: medal-in 0.6s cubic-bezier(0.2, 1.6, 0.4, 1) both;
}
.mini-medal small {
    font-size: 0.7rem;
    line-height: 1.15;
    color: rgb(255 255 255 / 0.85);
}
.disc {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.75rem;
    height: 2.75rem;
    border-radius: 999px;
    background: #fbbf24;
    color: #4c1d95;
    box-shadow: 0 0 0 4px rgb(251 191 36 / 0.25);
}
@keyframes medal-in {
    from {
        opacity: 0;
        transform: scale(0.3) rotate(-25deg);
    }
}
.awards-btn.p-button {
    background: #fbbf24;
    border-color: #fbbf24;
    color: #451a03;
}
.awards-btn.p-button:not(:disabled):hover {
    background: #f59e0b;
    border-color: #f59e0b;
    color: #451a03;
}
.month-banner {
    display: flex;
    align-items: center;
    gap: 0.9rem;
    padding: 0.9rem 1.1rem;
    border-radius: 1.25rem;
    background: #4c1d95;
    color: #fff;
    text-decoration: none;
    transition: transform 0.15s;
}
.month-banner:hover {
    transform: translateY(-2px);
}
.hero-art {
    position: absolute;
    right: 0.5rem;
    top: 0.75rem;
    width: 11rem;
    pointer-events: none;
}
@media (max-width: 639px) {
    .hero-art {
        width: 7.5rem;
        right: -0.5rem;
        top: 0.25rem;
        opacity: 0.9;
    }
}
.welcome {
    position: relative;
    overflow: hidden;
    padding: 1.4rem 1.4rem 1.5rem;
    border-radius: 24px;
    background: #7c3aed;
    color: #fff;
}
.welcome-art {
    position: absolute;
    right: 0.5rem;
    bottom: -0.25rem;
    width: 7.5rem;
    pointer-events: none;
}
.hero-extra {
    display: inline-flex;
    align-items: center;
    gap: 0.3rem;
    font-size: 0.8rem;
    color: rgb(255 255 255 / 0.8);
    text-decoration: none;
}
.hero-extra:hover {
    color: #fff;
}
.hero-extra i {
    font-size: 0.7rem;
}
</style>
