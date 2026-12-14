<script setup>
import CountUp from '@/components/CountUp.vue';
import MonthPicker from '@/components/MonthPicker.vue';
import Spot from '@/components/art/Spot.vue';
import CatDot from '@/components/CatDot.vue';
import Confetti from '@/components/art/Confetti.vue';
import TrophyArt from '@/components/art/TrophyArt.vue';
import { apiService } from '@/service/api';
import { addMonths, currentMonth, money, shortDate, shortMoney } from '@/utils/format';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

// "Tu mes": cómo te fue en el mes, con estadísticas y logros.
const route = useRoute();
const router = useRouter();
const month = ref(route.query.mes ?? addMonths(currentMonth(), -1));
const data = ref(null);
const error = ref(null);

async function load() {
    error.value = null;
    data.value = null;
    try {
        data.value = await apiService.getMonthly(month.value);
    } catch (err) {
        error.value = err.message;
    }
}
watch(month, load, { immediate: true });
watch(month, (m) => router.replace({ query: { mes: m } }));

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const name = (ym) => MONTHS[Number(ym.slice(5, 7)) - 1];
const fmt = (v) => money(v, data.value?.baseCurrency);

const headline = computed(() => {
    const d = data.value;
    if (!d) return '';
    if (d.vsPrev === null) return `Gastaste ${fmt(d.expense)} en total.`;
    const pct = Math.abs(Math.round(d.vsPrev));
    if (pct === 0) return `Gastaste lo mismo que en ${name(addMonths(d.month, -1))}.`;
    return d.vsPrev < 0 ? `Gastaste ${pct}% menos que en ${name(addMonths(d.month, -1))}\u00a0🎉` : `Gastaste ${pct}% más que en ${name(addMonths(d.month, -1))}.`;
});

const stats = computed(() => {
    const d = data.value;
    if (!d) return [];
    return [
        { label: 'Por día', value: fmt(d.perDay), icon: 'pi pi-calendar', color: 'violet' },
        { label: 'Gastos anotados', value: d.count, icon: 'pi pi-list', color: 'sky' },
        { label: 'Días sin gastar', value: `${d.noSpendDays} de ${d.days}`, icon: 'pi pi-sun', color: 'amber' },
        { label: 'Ahorro', value: d.savingsRate === null ? '—' : `${Math.round(d.savingsRate)}%`, icon: 'pi pi-wallet', color: 'green' },
        { label: 'Día que más gastás', value: d.busiestDay ?? '—', icon: 'pi pi-clock', color: 'pink', capitalize: true },
        { label: 'Compras en cuotas', value: d.installments.count ? `${d.installments.count} · ${fmt(d.installments.total)}` : 'Ninguna', icon: 'pi pi-credit-card', color: 'orange' },
        { label: 'Gastos en dólares', value: d.usdSpent ? money(d.usdSpent, 'USD') : 'Ninguno', icon: 'pi pi-dollar', color: 'teal' },
        { label: 'A tus metas', value: d.savedInGoals ? fmt(d.savedInGoals) : '—', icon: 'pi pi-flag', color: 'indigo' }
    ];
});

const maxDay = computed(() => Math.max(1, ...(data.value?.weekdays ?? []).map((w) => w.total)));
// Lunes primero.
const week = computed(() => {
    const w = data.value?.weekdays ?? [];
    return [...w.slice(1), ...w.slice(0, 1)];
});
</script>

<template>
    <div class="flex flex-col gap-4">
        <div class="page-bar">
            <MonthPicker v-model="month" />
        </div>
        <Message v-if="error" severity="error">{{ error }}</Message>

        <div v-if="!data && !error" class="flex flex-col gap-4">
            <Skeleton height="12rem" border-radius="24px" />
            <Skeleton height="10rem" border-radius="18px" />
        </div>

        <Card v-else-if="data && !data.hasData">
            <template #content>
                <div class="text-center py-6 flex flex-col items-center gap-3">
                    <Spot name="list" />
                    <div class="font-semibold">No hay movimientos en {{ name(month) }}</div>
                    <p class="text-muted-color m-0">Cuando anotes gastos e ingresos, acá vas a ver cómo te fue y los logros del mes.</p>
                </div>
            </template>
        </Card>

        <template v-else-if="data">
            <!-- Portada -->
            <section class="cover pop-in text-white">
                <div class="relative z-1 pr-28 sm:pr-52">
                    <div class="flex items-center gap-2 text-white/80 font-medium">
                        Tu {{ name(data.month) }}
                        <span v-if="data.isCurrent" class="live">en curso</span>
                    </div>
                    <CountUp :value="data.expense" :format="fmt" class="block text-4xl sm:text-5xl font-extrabold tracking-tight mt-1" />
                    <div class="text-white/85 mt-1">{{ headline }}</div>
                    <div class="grid grid-cols-3 sm:flex sm:flex-wrap gap-2 mt-4 -mr-24 sm:mr-0">
                        <span class="cover-pill"><small>Entró</small><b class="amount truncate sm:hidden">{{ shortMoney(data.income, data.baseCurrency) }}</b><b class="amount hidden sm:block">{{ fmt(data.income) }}</b></span>
                        <span class="cover-pill"><small>Te quedó</small><b class="amount truncate sm:hidden">{{ shortMoney(data.net, data.baseCurrency) }}</b><b class="amount hidden sm:block">{{ fmt(data.net) }}</b></span>
                        <span class="cover-pill amber"><small>Logros</small><b>{{ data.unlocked }} de {{ data.achievements.length }}</b></span>
                    </div>
                </div>
                <TrophyArt class="cover-art float" />
                <Confetti v-if="data.unlocked" :key="data.month" />
            </section>

            <!-- Logros -->
            <Card>
                <template #title>
                    <span class="flex items-center justify-between gap-2">
                        Logros del mes
                        <span class="text-sm font-medium text-muted-color">{{ data.unlocked }} de {{ data.achievements.length }}</span>
                    </span>
                </template>
                <template #content>
                    <ProgressBar :value="Math.round((data.unlocked / data.achievements.length) * 100)" :showValue="false" style="height: 0.45rem" class="mb-4" />
                    <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger">
                        <div v-for="a in data.achievements" :key="a.id" class="badge" :class="{ on: a.unlocked }">
                            <span class="medal">
                                <i :class="a.unlocked ? a.icon : 'pi pi-lock'" />
                            </span>
                            <span class="font-semibold leading-tight">{{ a.title }}</span>
                            <small class="text-muted-color leading-snug">{{ a.detail }}</small>
                        </div>
                    </div>
                </template>
            </Card>

            <!-- Números -->
            <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 stagger">
                <div v-for="s in stats" :key="s.label" class="tile">
                    <span class="tile-icon" :class="`c-${s.color}`"><i :class="s.icon" /></span>
                    <small class="text-muted-color">{{ s.label }}</small>
                    <b class="text-base sm:text-lg amount truncate" :class="{ 'first-letter:uppercase': s.capitalize }">{{ s.value }}</b>
                </div>
            </div>

            <div class="grid grid-cols-1 lg:grid-cols-2 gap-4 stagger">
                <!-- Lo más -->
                <Card>
                    <template #title>Lo más del mes</template>
                    <template #content>
                        <ul class="list-none p-0 m-0 flex flex-col gap-3">
                            <li v-if="data.biggest" class="highlight">
                                <CatDot v-if="data.biggest.emoji" :color="data.biggest.color" :emoji="data.biggest.emoji" size="lg" />
                                <span v-else class="icon-chip text-white" :style="{ background: data.biggest.color }"><i class="pi pi-bolt" /></span>
                                <span class="flex-1 min-w-0">
                                    <small class="text-muted-color block">El gasto más grande</small>
                                    <b class="block truncate">{{ data.biggest.description }}</b>
                                    <small class="text-muted-color">{{ data.biggest.category }} · {{ shortDate(data.biggest.date) }}</small>
                                </span>
                                <b class="amount">{{ fmt(data.biggest.amount) }}</b>
                            </li>
                            <li v-if="data.topPlace" class="highlight">
                                <span class="icon-chip bg-amber-400 text-amber-950"><i class="pi pi-heart-fill" /></span>
                                <span class="flex-1 min-w-0">
                                    <small class="text-muted-color block">Donde más volviste</small>
                                    <b class="block truncate">{{ data.topPlace.description }}</b>
                                    <small class="text-muted-color">{{ data.topPlace.count }} veces</small>
                                </span>
                                <b class="amount">{{ fmt(data.topPlace.total) }}</b>
                            </li>
                            <li v-if="data.categories[0]" class="highlight">
                                <CatDot v-if="data.categories[0].emoji" :color="data.categories[0].color" :emoji="data.categories[0].emoji" size="lg" />
                                <span v-else class="icon-chip text-white" :style="{ background: data.categories[0].color }"><i class="pi pi-tag" /></span>
                                <span class="flex-1 min-w-0">
                                    <small class="text-muted-color block">La categoría del mes</small>
                                    <b class="block truncate">{{ data.categories[0].name }}</b>
                                    <small class="text-muted-color">{{ data.categories[0].pct }}% de lo que gastaste</small>
                                </span>
                                <b class="amount">{{ fmt(data.categories[0].total) }}</b>
                            </li>
                        </ul>
                    </template>
                </Card>

                <!-- En qué y cuándo -->
                <Card>
                    <template #title>En qué y cuándo</template>
                    <template #content>
                        <div class="flex flex-col gap-3">
                            <div v-for="c in data.categories" :key="c.name" class="flex flex-col gap-1">
                                <div class="flex justify-between text-sm gap-2">
                                    <span class="flex items-center gap-2 truncate"><CatDot :color="c.color" :emoji="c.emoji" />{{ c.name }}</span>
                                    <span class="amount text-muted-color">{{ c.pct }}%</span>
                                </div>
                                <ProgressBar :value="c.pct" :showValue="false" style="height: 0.45rem" :pt="{ value: { style: { background: c.color } } }" />
                            </div>
                        </div>
                        <small class="block text-muted-color mt-6 mb-2">Por día de la semana</small>
                        <div class="week">
                            <div v-for="w in week" :key="w.day" class="week-col">
                                <div class="week-bar-wrap">
                                    <div class="week-bar" :class="{ top: w.total === maxDay }" :style="{ height: `${Math.max(4, (w.total / maxDay) * 100)}%` }" />
                                </div>
                                <small class="text-muted-color capitalize">{{ w.day.slice(0, 2) }}</small>
                            </div>
                        </div>
                    </template>
                </Card>
            </div>
        </template>
    </div>
</template>

<style scoped>
.cover {
    position: relative;
    overflow: hidden;
    border-radius: 1.5rem;
    padding: 1.5rem;
    background: #7c3aed;
}
@media (min-width: 640px) {
    .cover {
        padding: 1.75rem 2rem;
    }
}
.cover-art {
    position: absolute;
    right: 0.5rem;
    top: 50%;
    width: 12rem;
    margin-top: -6rem;
}
@media (max-width: 639px) {
    .cover-art {
        width: 7rem;
        top: 1rem;
        margin-top: 0;
        right: -0.25rem;
    }
}
.live {
    font-size: 0.7rem;
    font-weight: 700;
    padding: 0.1rem 0.5rem;
    border-radius: 999px;
    background: #fbbf24;
    color: #451a03;
}
.cover-pill {
    display: inline-flex;
    flex-direction: column;
    padding: 0.4rem 0.8rem;
    border-radius: 0.9rem;
    background: #6d28d9;
    line-height: 1.25;
}
@media (max-width: 639px) {
    .cover-pill b {
        font-size: 0.8rem;
    }
}
.cover-pill {
    min-width: 0;
}
.cover-pill small {
    font-size: 0.72rem;
    opacity: 0.8;
}
.cover-pill.amber {
    background: #fbbf24;
    color: #451a03;
}
.badge {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    gap: 0.35rem;
    padding: 1rem 0.75rem;
    border-radius: 1.1rem;
    border: 1px dashed var(--p-content-border-color);
    opacity: 0.6;
}
.badge.on {
    border-style: solid;
    border-color: transparent;
    background: var(--p-highlight-background);
    opacity: 1;
}
.medal {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 3.25rem;
    height: 3.25rem;
    border-radius: 999px;
    font-size: 1.3rem;
    background: var(--p-surface-100);
    color: var(--p-text-muted-color);
}
.app-dark .medal {
    background: var(--p-surface-800);
}
.badge.on .medal {
    background: #fbbf24;
    color: #4c1d95;
    box-shadow: 0 0 0 4px color-mix(in srgb, #fbbf24 30%, transparent);
    animation: medal 0.7s cubic-bezier(0.2, 1.6, 0.4, 1) both;
    animation-delay: inherit;
}
@keyframes medal {
    from {
        transform: scale(0.3) rotate(-30deg);
    }
}
.tile {
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
    padding: 0.9rem 1rem;
    border-radius: 1.1rem;
    background: var(--p-content-background);
    border: 1px solid var(--p-content-border-color);
    min-width: 0;
}
.tile-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2rem;
    height: 2rem;
    border-radius: 0.65rem;
    margin-bottom: 0.4rem;
    font-size: 0.85rem;
}
/* Cada color: fondo claro y letra oscura; en oscuro, fondo apenas teñido y letra clara. */
.tile-icon { background: var(--tint-bg); color: var(--tint-fg); }
.c-violet { --tint-bg: #ede9fe; --tint-fg: #6d28d9; --tint-dark: #c4b5fd; }
.c-sky { --tint-bg: #e0f2fe; --tint-fg: #0369a1; --tint-dark: #7dd3fc; }
.c-amber { --tint-bg: #fef3c7; --tint-fg: #b45309; --tint-dark: #fcd34d; }
.c-green { --tint-bg: #dcfce7; --tint-fg: #15803d; --tint-dark: #86efac; }
.c-pink { --tint-bg: #fce7f3; --tint-fg: #be185d; --tint-dark: #f9a8d4; }
.c-orange { --tint-bg: #ffedd5; --tint-fg: #c2410c; --tint-dark: #fdba74; }
.c-teal { --tint-bg: #ccfbf1; --tint-fg: #0f766e; --tint-dark: #5eead4; }
.c-indigo { --tint-bg: #e0e7ff; --tint-fg: #4338ca; --tint-dark: #a5b4fc; }
.app-dark .tile-icon {
    background: color-mix(in srgb, var(--tint-dark) 16%, transparent);
    color: var(--tint-dark);
}
.highlight {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.7rem;
    border-radius: 1rem;
    background: var(--p-surface-50);
}
.app-dark .highlight {
    background: var(--p-surface-800);
}
.week {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    gap: 0.5rem;
    height: 7rem;
}
.week-col {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.3rem;
}
.week-bar-wrap {
    flex: 1;
    width: 100%;
    display: flex;
    align-items: flex-end;
    justify-content: center;
}
.week-bar {
    width: 70%;
    max-width: 2.25rem;
    border-radius: 0.5rem;
    background: var(--p-primary-200);
    transform-origin: bottom;
    animation: grow-up 0.8s cubic-bezier(0.2, 0.8, 0.2, 1) both;
}
.app-dark .week-bar {
    background: var(--p-surface-600);
}
.week-bar.top {
    background: #7c3aed;
}
@keyframes grow-up {
    from {
        transform: scaleY(0);
    }
}
</style>
