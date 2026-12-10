<script setup>
import CardFormDialog from '@/components/CardFormDialog.vue';
import StatementTotals from '@/components/StatementTotals.vue';
import { useCatalog } from '@/service/catalog';
import { money } from '@/utils/format';
import { ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();
const { catalog } = useCatalog();
const dialog = ref(Boolean(route.query.nueva));

const usage = (c) => (c.creditLimit ? Math.min(100, Math.max(0, Math.round((c.used / c.creditLimit) * 100))) : 0);
</script>

<template>
    <div class="flex flex-col gap-4">
        <div class="flex justify-end">
            <Button label="Agregar tarjeta" icon="pi pi-plus" @click="dialog = true" />
        </div>
        <Message v-if="!catalog.cards.length" severity="secondary">Todavía no cargaste tarjetas.</Message>
        <div class="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            <Card v-for="c in catalog.cards" :key="c.id" class="cursor-pointer hover:shadow-lg transition-shadow" :class="{ 'opacity-60': c.archived }" @click="router.push(`/tarjetas/${c.id}`)">
                <template #title>
                    <div class="flex items-center gap-2">
                        <i class="pi pi-credit-card text-xl" :style="{ color: c.color }" />
                        {{ c.name }}
                        <Tag v-if="c.archived" value="Archivada" severity="secondary" />
                    </div>
                </template>
                <template #subtitle>Cierra el {{ c.closingDay }} · vence el {{ c.dueDay }}</template>
                <template #content>
                    <div class="flex justify-between items-end gap-2">
                        <span class="text-muted-color">Resumen actual</span>
                        <StatementTotals :totals="c.currentStatement.totals" />
                    </div>
                    <div v-if="c.creditLimit" class="flex flex-col gap-2 mt-4">
                        <ProgressBar :value="usage(c)" :showValue="false" style="height: 0.5rem" :pt="{ value: { style: { background: usage(c) > 85 ? 'var(--p-red-500)' : c.color } } }" />
                        <small class="text-muted-color">Disponible {{ money(c.available, c.currency) }} de {{ money(c.creditLimit, c.currency) }}</small>
                    </div>
                </template>
            </Card>
        </div>
        <CardFormDialog v-model:visible="dialog" />
    </div>
</template>
