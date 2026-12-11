<script setup>
import { computed } from 'vue';

// Gráfico de línea chico, sin ejes: la forma de una serie de valores.
const props = defineProps({
    points: { type: Array, required: true },
    color: { type: String, default: 'var(--p-primary-color)' },
    height: { type: Number, default: 40 }
});
const W = 100;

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
        <path :d="path.area" :fill="color" fill-opacity="0.1" />
        <path :d="path.line" fill="none" :stroke="color" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round" />
    </svg>
</template>
