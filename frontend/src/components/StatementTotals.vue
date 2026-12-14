<script setup>
import { money } from '@/utils/format';
import { computed } from 'vue';

// Saldo de un resumen por moneda, uno debajo del otro.
const props = defineProps({ totals: { type: Object, required: true } });
const rows = computed(() => Object.entries(props.totals).filter(([, t]) => t.charged || t.paid || t.refunded));
</script>

<template>
    <span class="inline-flex flex-col items-end amount font-semibold">
        <span v-for="[cur, t] in rows" :key="cur">{{ money(t.balance, cur) }}</span>
        <!-- Hereda el color: se ve bien sobre la tarjeta de color y en las listas. -->
        <span v-if="!rows.length" class="font-normal" style="opacity: 0.7">Sin consumos</span>
    </span>
</template>
