<script setup>
import { computed, useId } from 'vue';

// Gráfico de línea chico, sin ejes: la forma de una serie de valores.
const props = defineProps({
    points: { type: Array, required: true },
    color: { type: String, default: 'var(--p-primary-color)' },
    height: { type: Number, default: 40 }
});
const W = 100;
// Relleno que se desvanece hacia abajo (un color plano se veía como un bloque en modo oscuro).
const gradId = `spark-${useId()}`;

const path = computed(() => {
    const p = props.points;
    if (p.length < 2) return null;
    const min = Math.min(...p);
    const max = Math.max(...p);
    const span = max - min || 1;
    const pad = 3;
    const h = props.height - pad * 2;
    const xy = p.map((v, i) => [(i / (p.length - 1)) * W, pad + h - ((v - min) / span) * h]);
    const line = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join(' ');
    return { line, area: `${line} L${W},${props.height} L0,${props.height} Z`, last: xy.at(-1) };
});
</script>

<template>
    <svg v-if="path" :viewBox="`0 0 ${W} ${height}`" preserveAspectRatio="none" :height="height" class="block w-full overflow-visible" aria-hidden="true">
        <defs>
            <linearGradient :id="gradId" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" :style="{ stopColor: color, stopOpacity: 0.22 }" />
                <stop offset="1" :style="{ stopColor: color, stopOpacity: 0 }" />
            </linearGradient>
        </defs>
        <path :d="path.area" :fill="`url(#${gradId})`" />
        <path :d="path.line" fill="none" :stroke="color" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" />
    </svg>
</template>
