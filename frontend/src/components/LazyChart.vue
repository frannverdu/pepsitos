<script setup>
import { defineAsyncComponent } from 'vue';

// ApexCharts pesa ~290 KB: se baja recién cuando una pantalla muestra un gráfico,
// y mientras tanto queda un lugar del mismo alto (la pantalla no salta).
const VueApexCharts = defineAsyncComponent(() => import('vue3-apexcharts'));
defineOptions({ inheritAttrs: false });
const props = defineProps({ height: { type: [String, Number], default: 300 } });
</script>

<template>
    <Suspense>
        <VueApexCharts v-bind="$attrs" :height="props.height" />
        <template #fallback>
            <div :style="{ height: `${props.height}px` }" aria-hidden="true" />
        </template>
    </Suspense>
</template>
