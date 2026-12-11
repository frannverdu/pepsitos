<script setup>
// Marca de una categoría: su emoji sobre un círculo con un toque de su color,
// o un punto del color si no tiene emoji.
defineProps({
    color: { type: String, default: null },
    emoji: { type: String, default: null },
    // sm: en listas y selectores; md: al lado de títulos; lg: en filas de movimientos.
    size: { type: String, default: 'sm' }
});
</script>

<template>
    <span v-if="emoji" class="cat-emoji" :class="size" :style="{ '--c': color || '#94a3b8' }" aria-hidden="true">{{ emoji }}</span>
    <span v-else class="cat-dot" :class="size" :style="{ background: color || '#94a3b8' }" aria-hidden="true" />
</template>

<style scoped>
.cat-emoji {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
    border-radius: 999px;
    background: color-mix(in srgb, var(--c) 18%, transparent);
    line-height: 1;
}
.cat-emoji.sm {
    width: 1.5rem;
    height: 1.5rem;
    font-size: 0.85rem;
}
.cat-emoji.md {
    width: 2rem;
    height: 2rem;
    font-size: 1.05rem;
}
.cat-emoji.lg {
    width: 2.5rem;
    height: 2.5rem;
    font-size: 1.25rem;
}
.cat-dot {
    display: inline-block;
    flex-shrink: 0;
    border-radius: 999px;
}
.cat-dot.sm {
    width: 0.75rem;
    height: 0.75rem;
}
.cat-dot.md {
    width: 0.875rem;
    height: 0.875rem;
}
.cat-dot.lg {
    width: 2.5rem;
    height: 2.5rem;
}
</style>
