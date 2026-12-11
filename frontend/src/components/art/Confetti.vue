<script setup>
// Papelitos que caen una vez (decorativo). Se apaga con "reducir movimiento".
const COLORS = ['#7c3aed', '#fbbf24', '#f472b6', '#22c55e', '#38bdf8', '#c4b5fd'];
const props = defineProps({ count: { type: Number, default: 28 } });
const pieces = Array.from({ length: props.count }, (_, i) => ({
    left: `${(i * 37) % 100}%`,
    color: COLORS[i % COLORS.length],
    delay: `${((i * 53) % 60) / 100}s`,
    duration: `${1.4 + ((i * 29) % 70) / 100}s`,
    drift: `${((i * 41) % 80) - 40}px`,
    spin: `${((i * 67) % 720) - 360}deg`,
    round: i % 3 === 0
}));
</script>

<template>
    <div class="confetti" aria-hidden="true">
        <span
            v-for="(p, i) in pieces"
            :key="i"
            :class="{ round: p.round }"
            :style="{ left: p.left, background: p.color, animationDelay: p.delay, animationDuration: p.duration, '--drift': p.drift, '--spin': p.spin }"
        />
    </div>
</template>

<style scoped>
.confetti {
    position: absolute;
    inset: 0;
    overflow: hidden;
    pointer-events: none;
    z-index: 2;
}
span {
    position: absolute;
    top: -12px;
    width: 7px;
    height: 11px;
    border-radius: 2px;
    opacity: 0;
    animation-name: fall;
    animation-timing-function: cubic-bezier(0.3, 0.6, 0.6, 1);
    animation-fill-mode: forwards;
}
span.round {
    width: 8px;
    height: 8px;
    border-radius: 999px;
}
@keyframes fall {
    0% {
        opacity: 1;
        transform: translate(0, 0) rotate(0);
    }
    85% {
        opacity: 1;
    }
    100% {
        opacity: 0;
        transform: translate(var(--drift), 260px) rotate(var(--spin));
    }
}
@media (prefers-reduced-motion: reduce) {
    .confetti {
        display: none;
    }
}
</style>
