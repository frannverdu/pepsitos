<script setup>
import { addMonths, monthName } from '@/utils/format';

const month = defineModel({ type: String, required: true });
</script>

<template>
    <div class="flex justify-center">
        <div class="month-pill">
            <Button icon="pi pi-chevron-left" text rounded size="small" aria-label="Mes anterior" @click="month = addMonths(month, -1)" />
            <span class="font-semibold capitalize w-36 text-center">{{ monthName(month) }}</span>
            <Button icon="pi pi-chevron-right" text rounded size="small" aria-label="Mes siguiente" @click="month = addMonths(month, 1)" />
        </div>
    </div>
</template>

<style scoped>
.month-pill {
    display: inline-flex;
    align-items: center;
    gap: 0.25rem;
    padding: 0.2rem;
    border-radius: 999px;
    background: var(--p-content-background);
    border: 1px solid var(--p-content-border-color);
}
</style>
