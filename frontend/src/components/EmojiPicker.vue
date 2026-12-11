<script setup>
import { ref } from 'vue';

// Elegir el emoji de una categoría: una grilla con los más comunes y un campo
// para escribir o pegar cualquier otro.
const emoji = defineModel({ type: String, default: null });

const EMOJIS = [
    '🍽️', '🛒', '🛵', '🍝', '🍔', '🍕', '☕', '🍻', '🍫', '🥦',
    '🚗', '⛽', '🚕', '🚌', '🅿️', '🔧', '✈️', '🧳', '🏨', '🎫',
    '🏠', '🔑', '🏢', '🛋️', '🧽', '💡', '🔥', '💧', '🌐', '📱',
    '🩺', '💊', '🏋️', '🧘', '👕', '👟', '💇', '🎁', '🐾', '👶',
    '🎉', '🎮', '🎬', '🎵', '📺', '📚', '🎓', '💻', '🧾', '🏦',
    '💼', '💰', '📈', '💵', '⭐', '🏷️', '🔁', '📦', '❤️', '🌱'
];

const custom = ref('');
function pickCustom() {
    // Se queda con el primer emoji (o carácter) de lo que se escribió.
    const first = [...new Intl.Segmenter().segment(custom.value.trim())][0]?.segment;
    if (first) emoji.value = first;
    custom.value = '';
}
</script>

<template>
    <div class="flex flex-col gap-2">
        <div class="emoji-grid">
            <button type="button" class="emoji-btn none" :class="{ on: !emoji }" aria-label="Sin emoji" @click="emoji = null"><i class="pi pi-ban" /></button>
            <button v-for="e in EMOJIS" :key="e" type="button" class="emoji-btn" :class="{ on: emoji === e }" :aria-label="e" @click="emoji = e">{{ e }}</button>
        </div>
        <InputText v-model="custom" placeholder="¿Otro? Escribilo o pegalo acá" size="small" fluid @keyup.enter.prevent="pickCustom" @blur="pickCustom" />
    </div>
</template>

<style scoped>
.emoji-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(2.25rem, 1fr));
    gap: 0.25rem;
    max-height: 9.5rem;
    overflow-y: auto;
    padding: 0.125rem;
}
.emoji-btn {
    height: 2.25rem;
    border: 2px solid transparent;
    border-radius: 0.6rem;
    background: var(--p-surface-100);
    font-size: 1.15rem;
    line-height: 1;
    cursor: pointer;
    transition: transform 0.12s ease, border-color 0.12s ease;
}
.app-dark .emoji-btn {
    background: var(--p-surface-800);
}
.emoji-btn:hover {
    transform: scale(1.08);
}
.emoji-btn.on {
    border-color: var(--p-primary-color);
    background: color-mix(in srgb, var(--p-primary-color) 14%, transparent);
}
.emoji-btn.none {
    color: var(--p-text-muted-color);
    font-size: 0.85rem;
}
</style>
