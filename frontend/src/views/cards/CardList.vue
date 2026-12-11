<script setup>
import Spot from '@/components/art/Spot.vue';
import CardFormDialog from '@/components/CardFormDialog.vue';
import CreditCardFace from '@/components/CreditCardFace.vue';
import StatementTotals from '@/components/StatementTotals.vue';
import UpcomingCard from '@/components/UpcomingCard.vue';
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
        <Card v-if="!catalog.cards.length">
            <template #content>
                <div class="text-center py-6 flex flex-col items-center gap-3">
                    <Spot name="credit-card" />
                    <div class="font-semibold">Todavía no cargaste tarjetas</div>
                    <p class="text-muted-color m-0 max-w-md">Cargá cada tarjeta con su día de cierre y vencimiento: armamos los resúmenes solos y las compras en cuotas caen en el mes que corresponde.</p>
                </div>
            </template>
        </Card>
        <div class="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6 stagger">
            <button
                v-for="c in catalog.cards"
                :key="c.id"
                type="button"
                class="card-item text-left"
                :class="{ 'opacity-60': c.archived }"
                @click="router.push(`/tarjetas/${c.id}`)"
            >
                <CreditCardFace :card="c">
                    <template #badge><Tag v-if="c.archived" value="Archivada" severity="secondary" /></template>
                    <span class="block text-xs" style="opacity: 0.85">Resumen actual</span>
                    <StatementTotals :totals="c.currentStatement.totals" class="text-lg" />
                </CreditCardFace>
                <div v-if="c.creditLimit" class="flex flex-col gap-1.5 px-1 pt-3">
                    <ProgressBar :value="usage(c)" :showValue="false" style="height: 0.45rem" :pt="{ value: { style: { background: usage(c) > 85 ? 'var(--p-red-500)' : c.color } } }" />
                    <small class="text-muted-color">Disponible <b class="text-color">{{ money(c.available, c.currency) }}</b> de {{ money(c.creditLimit, c.currency) }}</small>
                </div>
            </button>
        </div>
        <UpcomingCard v-if="catalog.cards.length" class="max-w-2xl" />
        <CardFormDialog v-model:visible="dialog" />
    </div>
</template>

<style scoped>
.card-item {
    border: 0;
    background: transparent;
    padding: 0;
    font: inherit;
    color: inherit;
    cursor: pointer;
    transition: transform 0.15s;
}
.card-item:hover {
    transform: translateY(-2px);
}
</style>
