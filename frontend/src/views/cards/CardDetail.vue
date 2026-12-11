<script setup>
import { pageTitle } from '@/service/pageTitle';
import CreditCardFace from '@/components/CreditCardFace.vue';
import CardFormDialog from '@/components/CardFormDialog.vue';
import StatementTotals from '@/components/StatementTotals.vue';
import TransactionFormDialog from '@/components/TransactionFormDialog.vue';
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { money, monthName, shortDate, STATEMENT_STATUS } from '@/utils/format';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();
const { catalog } = useCatalog();

const card = computed(() => catalog.cards.find((c) => c.id === route.params.id));
const statements = ref([]);
const loading = ref(false);
const editDialog = ref(false);
const addDialog = ref(false);

async function load() {
    if (!route.params.id) return;
    loading.value = true;
    try {
        statements.value = await apiService.getStatements(route.params.id);
    } finally {
        loading.value = false;
    }
}
watch([() => route.params.id, () => catalog.version], load, { immediate: true });

watch(card, (c) => (pageTitle.value = c?.name ?? null), { immediate: true });

// Gasto o devolución en esta tarjeta (las devoluciones se cargan solo desde acá o el resumen).
const addRefund = ref(false);
function openAdd(refund) {
    addRefund.value = refund;
    addDialog.value = true;
}

const usage = computed(() => (card.value?.creditLimit ? Math.min(100, Math.max(0, Math.round((card.value.used / card.value.creditLimit) * 100))) : 0));
</script>

<template>
    <div v-if="card" class="flex flex-col gap-4">
        <div class="flex items-center gap-2 flex-wrap">
            <span class="flex-1" />
            <Button label="Editar" icon="pi pi-pencil" severity="secondary" outlined @click="editDialog = true" />
            <Button label="Devolución" icon="pi pi-replay" severity="secondary" outlined @click="openAdd(true)" />
            <Button label="Nuevo gasto" icon="pi pi-plus" @click="openAdd(false)" />
        </div>

        <div class="grid grid-cols-1 md:grid-cols-[minmax(0,22rem)_1fr] gap-4 items-stretch">
            <CreditCardFace :card="card" />
            <Card>
                <template #title>Límite</template>
                <template #content>
                    <div v-if="card.creditLimit" class="flex flex-col gap-3">
                        <div class="flex flex-wrap gap-x-8 gap-y-2">
                            <div><small class="text-muted-color block">Usado</small><b class="text-lg amount">{{ money(card.used, card.currency) }}</b></div>
                            <div><small class="text-muted-color block">Disponible</small><b class="text-lg amount">{{ money(card.available, card.currency) }}</b></div>
                            <div><small class="text-muted-color block">Límite</small><b class="text-lg amount">{{ money(card.creditLimit, card.currency) }}</b></div>
                        </div>
                        <ProgressBar :value="usage" :showValue="false" style="height: 0.5rem" :pt="{ value: { style: { background: card.color } } }" />
                    </div>
                    <small v-else class="text-muted-color">Sin límite cargado. Podés ponerlo desde Editar.</small>
                </template>
            </Card>
        </div>

        <Card :pt="{ body: { class: 'p-0!' } }" class="overflow-hidden">
            <template #content>
                <DataTable :value="statements" :loading="loading" dataKey="month" rowHover class="cursor-pointer" @row-click="router.push(`/tarjetas/${card.id}/${$event.data.month}`)">
                    <Column header="Resumen">
                        <template #body="{ data }">
                            <div class="flex flex-col gap-1">
                                <span class="font-semibold capitalize">{{ monthName(data.month) }}</span>
                                <small class="text-muted-color">Cierre {{ shortDate(data.closingDate) }} · vence {{ shortDate(data.dueDate) }}</small>
                            </div>
                        </template>
                    </Column>
                    <Column header="Estado">
                        <template #body="{ data }"><Tag :value="STATEMENT_STATUS[data.status].label" :severity="STATEMENT_STATUS[data.status].severity" /></template>
                    </Column>
                    <Column header="Saldo" headerClass="text-right" bodyClass="text-right" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                        <template #body="{ data }"><StatementTotals :totals="data.totals" /></template>
                    </Column>
                </DataTable>
            </template>
        </Card>

        <CardFormDialog v-model:visible="editDialog" :card="card" />
        <TransactionFormDialog v-model:visible="addDialog" :defaults="{ cardId: card.id, refund: addRefund }" />
    </div>
    <Message v-else severity="warn">Tarjeta no encontrada.</Message>
</template>
