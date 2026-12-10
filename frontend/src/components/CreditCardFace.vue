<script setup>
import { computed } from 'vue';

// Tarjeta de crédito dibujada: color liso de la tarjeta, chip y datos de cierre.
const props = defineProps({
    card: { type: Object, required: true },
    compact: { type: Boolean, default: false }
});

// Texto oscuro sobre colores claros (amarillo, celeste...).
const ink = computed(() => {
    const hex = (props.card.color || '#7c3aed').replace('#', '');
    const n = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16) / 255);
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    return lum > 0.62 ? '#1f2937' : '#ffffff';
});
</script>

<template>
    <div class="face" :class="{ compact }" :style="{ background: card.color || '#7c3aed', color: ink }">
        <svg class="deco" viewBox="0 0 200 120" aria-hidden="true">
            <circle cx="170" cy="10" r="60" :fill="ink" opacity="0.08" />
            <circle cx="190" cy="100" r="40" :fill="ink" opacity="0.07" />
        </svg>
        <div class="relative flex items-start justify-between gap-2">
            <span class="font-bold text-lg leading-tight truncate">{{ card.name }}</span>
            <slot name="badge" />
        </div>
        <svg class="relative chip" viewBox="0 0 40 30" aria-hidden="true">
            <rect width="40" height="30" rx="6" fill="#fcd34d" />
            <path d="M0 10h12M0 20h12M28 10h12M28 20h12M12 0v30M28 0v30" stroke="#d97706" stroke-width="1.6" />
        </svg>
        <div class="relative flex items-end justify-between gap-3">
            <span class="text-xs leading-snug" style="opacity: 0.85">
                Cierra el {{ card.closingDay }}<br />Vence el {{ card.dueDay }}
            </span>
            <span class="text-right"><slot /></span>
        </div>
    </div>
</template>

<style scoped>
.face {
    position: relative;
    overflow: hidden;
    aspect-ratio: 1.7;
    border-radius: 1.25rem;
    padding: 1.1rem 1.25rem;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
}
.face.compact {
    aspect-ratio: auto;
    min-height: 9.5rem;
}
.deco {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
}
.chip {
    width: 2.6rem;
}
</style>
