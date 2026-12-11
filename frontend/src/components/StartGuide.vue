<script setup>
import Confetti from '@/components/art/Confetti.vue';
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { useGuide } from '@/service/guide';
import { isStandalone } from '@/service/push';
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

// Guía de inicio: los primeros pasos para dejar la app lista, con una barra de
// progreso. Los opcionales se pueden saltear; la guía se puede ocultar y volver
// a mostrar desde Ajustes.
const router = useRouter();
const { catalog } = useCatalog();
const guide = useGuide();
const progress = ref(null);

async function load() {
    progress.value = await apiService.getProgress().catch(() => null);
}
watch(() => catalog.version, load, { immediate: true });

const STEPS = [
    {
        key: 'account',
        icon: 'pi pi-wallet',
        title: 'Cargá tus cuentas',
        text: 'Banco, efectivo, billeteras, cuentas en dólares: cada una con lo que tiene hoy.',
        cta: 'Agregar cuenta',
        to: { path: '/cuentas', query: { nueva: 1 } },
        done: (p) => p.accounts > 0
    },
    {
        key: 'card',
        icon: 'pi pi-credit-card',
        title: 'Sumá tus tarjetas',
        text: 'Con su día de cierre y vencimiento: armamos los resúmenes y las cuotas caen solas en cada mes.',
        cta: 'Agregar tarjeta',
        to: { path: '/tarjetas', query: { nueva: 1 } },
        skip: 'No tengo',
        done: (p) => p.cards > 0
    },
    {
        key: 'tx',
        icon: 'pi pi-bolt',
        title: 'Cargá tu primer gasto',
        text: 'Con la carga rápida es un toque: el monto, la categoría y listo.',
        cta: 'Cargar un gasto',
        to: '/rapido',
        done: (p) => p.transactions > 0
    },
    {
        key: 'recurring',
        icon: 'pi pi-replay',
        title: 'Anotá tus gastos fijos',
        text: 'Alquiler, servicios, suscripciones: te avisamos cuando vencen y los cargás con un toque.',
        cta: 'Agregar gastos fijos',
        to: '/recurrentes',
        skip: 'Ahora no',
        done: (p) => p.recurrings > 0
    },
    {
        key: 'budget',
        icon: 'pi pi-chart-bar',
        title: 'Poné un presupuesto',
        text: 'Un tope por mes para lo que quieras cuidar. Te avisamos al llegar al 80%.',
        cta: 'Armar presupuestos',
        to: '/presupuestos',
        skip: 'Ahora no',
        done: (p) => p.budgets > 0
    },
    {
        key: 'install',
        icon: 'pi pi-mobile',
        title: 'Instalala y activá los avisos',
        text: 'Queda como una app más en el celular y te avisamos los vencimientos de las tarjetas.',
        cta: 'Ver cómo',
        to: { path: '/ajustes', query: { tab: 'notifications' } },
        skip: 'Ahora no',
        done: () => isStandalone() || (typeof Notification !== 'undefined' && Notification.permission === 'granted')
    }
];

const steps = computed(() => {
    const p = progress.value;
    if (!p) return [];
    return STEPS.map((s) => {
        const done = s.done(p);
        return { ...s, done, skipped: !done && guide.skipped.includes(s.key) };
    });
});
const finished = computed(() => steps.value.filter((s) => s.done || s.skipped).length);
const current = computed(() => steps.value.find((s) => !s.done && !s.skipped)?.key ?? null);
const allDone = computed(() => steps.value.length && !current.value);
// Se muestra sola a quien recién empieza (o si la pidió desde Ajustes).
const show = computed(() => !guide.hidden && progress.value && (guide.forced || progress.value.transactions < 30));
const pct = computed(() => (steps.value.length ? Math.round((finished.value / steps.value.length) * 100) : 0));

function go(s) {
    router.push(s.to);
}
function skip(s) {
    guide.skipped = [...guide.skipped, s.key];
}
function undoSkip(s) {
    guide.skipped = guide.skipped.filter((k) => k !== s.key);
}
</script>

<template>
    <Card v-if="show && steps.length" class="guide overflow-hidden">
        <template #content>
            <div v-if="allDone" class="relative flex flex-col items-center text-center gap-2 py-3">
                <Confetti :count="18" />
                <span class="text-4xl pop-in">🎉</span>
                <b class="text-lg">¡Ya está todo listo!</b>
                <p class="m-0 text-muted-color text-sm max-w-sm">Ya sabés lo básico de Pepsitos. Desde acá todo es cargar los gastos y mirar cómo te va.</p>
                <Button label="Cerrar la guía" class="mt-2" @click="guide.hidden = true" />
            </div>
            <template v-else>
                <div class="flex items-start gap-3">
                    <div class="flex-1 min-w-0">
                        <b class="block text-lg">Primeros pasos</b>
                        <small class="text-muted-color">{{ finished }} de {{ steps.length }} · dejá la app lista en un par de minutos</small>
                    </div>
                    <Button icon="pi pi-times" text rounded severity="secondary" size="small" aria-label="Ocultar la guía" v-tooltip.left="'Ocultar la guía'" @click="guide.hidden = true" />
                </div>
                <div class="guide-bar mt-3 mb-4"><span :style="{ width: `${pct}%` }" /></div>
                <ol class="list-none p-0 m-0 flex flex-col gap-1.5">
                    <li v-for="(s, i) in steps" :key="s.key" class="step" :class="{ done: s.done, skipped: s.skipped, current: s.key === current }">
                        <span class="step-dot">
                            <i v-if="s.done" class="pi pi-check" />
                            <template v-else>{{ i + 1 }}</template>
                        </span>
                        <div class="flex-1 min-w-0">
                            <div class="flex items-center gap-2">
                                <span class="step-title">{{ s.title }}</span>
                                <button v-if="s.skipped" type="button" class="link-btn" @click="undoSkip(s)">Hacerlo</button>
                            </div>
                            <div v-if="s.key === current" class="step-body">
                                <p class="m-0 text-sm text-muted-color">{{ s.text }}</p>
                                <div class="flex flex-wrap items-center gap-2 mt-3">
                                    <Button :label="s.cta" :icon="s.icon" size="small" @click="go(s)" />
                                    <Button v-if="s.skip" :label="s.skip" size="small" text severity="secondary" @click="skip(s)" />
                                </div>
                            </div>
                        </div>
                    </li>
                </ol>
            </template>
        </template>
    </Card>
</template>

<style scoped>
.guide {
    border: 1.5px solid color-mix(in srgb, var(--p-primary-color) 35%, transparent);
}
.guide-bar {
    height: 0.5rem;
    border-radius: 999px;
    background: var(--p-surface-100);
    overflow: hidden;
}
.app-dark .guide-bar {
    background: var(--p-surface-800);
}
.guide-bar span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--p-primary-color);
    transition: width 0.6s cubic-bezier(0.22, 1, 0.36, 1);
}
.step {
    display: flex;
    gap: 0.75rem;
    padding: 0.55rem 0.6rem;
    border-radius: 0.9rem;
}
.step.current {
    background: color-mix(in srgb, var(--p-primary-color) 7%, transparent);
    padding: 0.8rem 0.7rem;
}
.step-dot {
    width: 1.75rem;
    height: 1.75rem;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 999px;
    font-size: 0.8rem;
    font-weight: 700;
    border: 2px solid var(--p-content-border-color);
    color: var(--p-text-muted-color);
}
.step.current .step-dot {
    border-color: var(--p-primary-color);
    color: var(--p-primary-color);
}
.step.done .step-dot {
    border-color: #22c55e;
    background: #22c55e;
    color: #fff;
    animation: pop 0.4s cubic-bezier(0.2, 1.4, 0.4, 1) both;
}
.step-title {
    font-weight: 600;
    line-height: 1.75rem;
}
.step.done .step-title,
.step.skipped .step-title {
    color: var(--p-text-muted-color);
    font-weight: 500;
}
.step.done .step-title {
    text-decoration: line-through;
    text-decoration-color: color-mix(in srgb, var(--p-text-muted-color) 60%, transparent);
}
.step-body {
    animation: fade-up 0.3s ease both;
}
.link-btn {
    border: 0;
    background: transparent;
    color: var(--p-primary-color);
    font: inherit;
    font-size: 0.8rem;
    cursor: pointer;
    padding: 0;
}
@keyframes pop {
    from {
        transform: scale(0.4);
    }
}
@media (prefers-reduced-motion: reduce) {
    .step.done .step-dot,
    .step-body {
        animation: none;
    }
}
</style>
