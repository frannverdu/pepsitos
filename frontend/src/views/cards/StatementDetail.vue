<script setup>
import { pageTitle } from '@/service/pageTitle';
import CardPaymentDialog from '@/components/CardPaymentDialog.vue';
import CatDot from '@/components/CatDot.vue';
import StatementDatesDialog from '@/components/StatementDatesDialog.vue';
import TransactionFormDialog from '@/components/TransactionFormDialog.vue';
import TxAmount from '@/components/TxAmount.vue';
import { deleteWithUndo, isPendingDelete } from '@/service/undo';
import { useToast } from 'primevue/usetoast';
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { addMonths, categoryLabel, money, monthName, shortDate, STATEMENT_STATUS } from '@/utils/format';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const toast = useToast();
const route = useRoute();
const router = useRouter();
const { catalog, reload } = useCatalog();

const st = ref(null);
const error = ref(null);
const editing = ref(null);
const dialogs = ref({ tx: false, add: false, pay: false, dates: false });

async function load() {
    error.value = null;
    try {
        st.value = await apiService.getStatement(route.params.id, route.params.month);
    } catch (err) {
        error.value = err.message;
    }
}
watch([() => route.params.id, () => route.params.month, () => catalog.version], load, { immediate: true });

const totals = computed(() => Object.entries(st.value?.totals ?? {}).map(([currency, t]) => ({ currency, ...t })));
watch(st, (s) => (pageTitle.value = s?.card.name ?? null), { immediate: true });
const addRefund = ref(false);
function openAdd(refund) {
    addRefund.value = refund;
    dialogs.value.add = true;
}
const go = (n) => router.push(`/tarjetas/${route.params.id}/${addMonths(route.params.month, n)}`);

function edit(t) {
    editing.value = t;
    dialogs.value.tx = true;
}

function removePayment(p) {
    deleteWithUndo({
        key: p.id,
        message: `Borraste el pago de ${money(p.toAmount, p.toCurrency)}`,
        run: () => apiService.deleteTransaction(p.id),
        onDone: reload,
        toast
    });
}
</script>

<template>
    <Message v-if="error" severity="error">{{ error }}</Message>
    <div v-else-if="st" class="flex flex-col gap-4">
        <div class="flex items-center gap-2">
            <span class="flex-1" />
            <Button icon="pi pi-chevron-left" severity="secondary" outlined aria-label="Resumen anterior" @click="go(-1)" />
            <Button icon="pi pi-chevron-right" severity="secondary" outlined aria-label="Resumen siguiente" @click="go(1)" />
        </div>

        <Card>
            <template #title>
                <div class="flex items-center gap-2 flex-wrap">
                    <span class="capitalize">{{ monthName(st.month) }}</span>
                    <Tag :value="STATEMENT_STATUS[st.status].label" :severity="STATEMENT_STATUS[st.status].severity" />
                </div>
            </template>
            <template #subtitle>
                Cierre {{ shortDate(st.closingDate) }} · vence {{ shortDate(st.dueDate) }}
                <span v-if="st.overridden">(fechas reales)</span>
                <Button label="Cambiar fechas" link size="small" class="p-0! ml-2" @click="dialogs.dates = true" />
            </template>
            <template #content>
                <DataTable v-if="totals.length" :value="totals" dataKey="currency" size="small">
                    <Column field="currency" header="" />
                    <Column header="Consumos" headerClass="text-right" bodyClass="text-right amount" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                        <template #body="{ data }">{{ money(data.charged, data.currency) }}</template>
                    </Column>
                    <Column header="Reintegros" headerClass="text-right hidden sm:table-cell" bodyClass="text-right amount hidden sm:table-cell" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                        <template #body="{ data }">{{ money(data.refunded, data.currency) }}</template>
                    </Column>
                    <Column header="Pagado" headerClass="text-right" bodyClass="text-right amount" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                        <template #body="{ data }">{{ money(data.paid, data.currency) }}</template>
                    </Column>
                    <Column header="Saldo" headerClass="text-right" bodyClass="text-right amount font-semibold" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                        <template #body="{ data }">{{ money(data.balance, data.currency) }}</template>
                    </Column>
                </DataTable>
                <p v-else class="text-muted-color m-0">Sin consumos.</p>
            </template>
            <template #footer>
                <div class="flex gap-2 flex-wrap">
                    <Button label="Agregar gasto" icon="pi pi-plus" severity="secondary" outlined @click="openAdd(false)" />
                    <Button label="Devolución" icon="pi pi-replay" severity="secondary" outlined @click="openAdd(true)" />
                    <Button label="Registrar pago" icon="pi pi-dollar" @click="dialogs.pay = true" />
                </div>
            </template>
        </Card>

        <Card v-if="st.payments.some((t) => !isPendingDelete(t))" :pt="{ body: { class: 'p-0!' } }" class="overflow-hidden">
            <template #title><div class="px-5 pt-5">Pagos</div></template>
            <template #content>
                <DataTable :value="st.payments.filter((t) => !isPendingDelete(t))" dataKey="id">
                    <Column header="Fecha"><template #body="{ data }">{{ shortDate(data.date) }}</template></Column>
                    <Column field="accountName" header="Desde" />
                    <Column header="Monto" headerClass="text-right" bodyClass="text-right" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                        <template #body="{ data }">
                            <span class="amount font-semibold text-green-600 dark:text-green-400">{{ money(data.toAmount, data.toCurrency) }}</span>
                            <small v-if="data.currency !== data.toCurrency" class="block text-muted-color">{{ money(data.amount, data.currency) }}</small>
                        </template>
                    </Column>
                    <Column headerClass="w-12">
                        <template #body="{ data }">
                            <Button icon="pi pi-trash" severity="danger" text rounded aria-label="Borrar pago" @click="removePayment(data)" />
                        </template>
                    </Column>
                </DataTable>
            </template>
        </Card>

        <Card :pt="{ body: { class: 'p-0!' } }" class="overflow-hidden">
            <template #title><div class="px-5 pt-5">Consumos</div></template>
            <template #content>
                <DataTable :value="st.items.filter((t) => !isPendingDelete(t))" dataKey="id" rowHover class="cursor-pointer" @row-click="edit($event.data)">
                    <template #empty><div class="text-center text-muted-color py-6">Sin consumos.</div></template>
                    <Column header="Fecha" headerClass="w-24"><template #body="{ data }">{{ shortDate(data.date) }}</template></Column>
                    <Column header="Descripción">
                        <template #body="{ data }">
                            <div class="flex flex-col gap-1">
                                <span class="flex items-center gap-2 flex-wrap">
                                    {{ data.description || data.categoryName || 'Consumo' }}
                                    <Tag v-if="data.installmentTotal" :value="`${data.installmentNumber}/${data.installmentTotal}`" severity="secondary" />
                                </span>
                                <small v-if="data.adjustment" class="text-muted-color flex items-center gap-1"><i class="pi pi-sliders-h text-xs" />Ajuste</small>
                                <small v-else-if="data.kind === 'income'" class="text-muted-color flex items-center gap-1"><i class="pi pi-replay text-xs" />Devolución</small>
                                <small v-else-if="data.categoryName" class="text-muted-color flex items-center gap-1">
                                    <CatDot :color="data.categoryColor" :emoji="data.categoryEmoji" />{{ categoryLabel(data.categoryName, data.categoryParentName) }}
                                </small>
                            </div>
                        </template>
                    </Column>
                    <Column header="Monto" headerClass="text-right" bodyClass="text-right" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                        <template #body="{ data }"><TxAmount :tx="data" /></template>
                    </Column>
                </DataTable>
            </template>
        </Card>

        <TransactionFormDialog v-model:visible="dialogs.tx" :transaction="editing" />
        <TransactionFormDialog v-model:visible="dialogs.add" :defaults="{ cardId: st.card.id, refund: addRefund }" />
        <CardPaymentDialog v-model:visible="dialogs.pay" :statement="st" />
        <StatementDatesDialog v-model:visible="dialogs.dates" :statement="st" />
    </div>
    <div v-else class="flex flex-col gap-4">
        <Skeleton height="10rem" />
        <Skeleton height="16rem" />
    </div>
</template>
