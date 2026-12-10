<script setup>
import { onBeforeUnmount, ref, watch } from 'vue';

// Número que "cuenta" hasta su valor cuando aparece o cambia.
const props = defineProps({
    value: { type: Number, default: 0 },
    format: { type: Function, default: (v) => String(Math.round(v)) },
    duration: { type: Number, default: 900 }
});

const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const shown = ref(reduce ? props.value : 0);
let raf = null;

function run(from, to) {
    cancelAnimationFrame(raf);
    if (reduce || from === to) return (shown.value = to);
    const start = performance.now();
    const step = (now) => {
        const t = Math.min(1, (now - start) / props.duration);
        const eased = 1 - Math.pow(1 - t, 3);
        shown.value = from + (to - from) * eased;
        if (t < 1) raf = requestAnimationFrame(step);
        else shown.value = to;
    };
    raf = requestAnimationFrame(step);
}

watch(() => props.value, (to, from) => run(from ?? 0, to), { immediate: true });
onBeforeUnmount(() => cancelAnimationFrame(raf));
</script>

<template>
    <span class="amount">{{ format(shown) }}</span>
</template>
