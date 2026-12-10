<script setup>
import { addMonths, monthName } from '@/utils/format';

const month = defineModel({ type: String, required: true });
</script>

<template>
    <div class="flex items-center justify-center gap-2">
        <Button icon="pi pi-chevron-left" text rounded aria-label="Mes anterior" @click="month = addMonths(month, -1)" />
        <span class="font-semibold capitalize w-40 text-center">{{ monthName(month) }}</span>
        <Button icon="pi pi-chevron-right" text rounded aria-label="Mes siguiente" @click="month = addMonths(month, 1)" />
    </div>
</template>
