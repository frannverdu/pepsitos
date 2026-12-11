<script setup>
import Spot from '@/components/art/Spot.vue';
import CatDot from '@/components/CatDot.vue';
import MonthPicker from '@/components/MonthPicker.vue';
import TransactionFormDialog from '@/components/TransactionFormDialog.vue';
import CategorySelect from '@/components/CategorySelect.vue';
import TxAmount from '@/components/TxAmount.vue';
import TxCardList from '@/components/TxCardList.vue';
import { isPendingDelete } from '@/service/undo';
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { categoryLabel, currentMonth, KIND_LABELS, money, shortDate } from '@/utils/format';
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();
const { catalog } = useCatalog();

const month = ref(route.query.mes ?? currentMonth());
const source = ref(route.query.cuenta ? `acc:${route.query.cuenta}` : route.query.tarjeta ? `card:${route.query.tarjeta}` : null);
const categoryId = ref(route.query.categoria ?? null);
const search = ref(route.query.q ?? '');
const appliedSearch = ref(search.value);
// Al buscar se puede mirar en todos los meses (para encontrar "aquella compra").
const allMonths = ref(route.query.todos === '1');

const allRows = ref([]);
// Sin lo que se acaba de borrar (todavía se puede deshacer).
const rows = computed(() => allRows.value.filter((t) => !isPendingDelete(t)));
const loading = ref(false);
const editing = ref(null);
const dialog = ref(false);

const filters = computed(() => {
    const [type, id] = (source.value ?? '').split(':');
    return {
        month: allMonths.value && appliedSearch.value ? undefined : month.value,
        accountId: type === 'acc' ? id : undefined,
        cardId: type === 'card' ? id : undefined,
        categoryId: categoryId.value ?? undefined,
        q: appliedSearch.value || undefined
    };
});
const accountId = computed(() => filters.value.accountId ?? null);

async function load() {
    loading.value = true;
    try {
        allRows.value = await apiService.getTransactions(filters.value);
    } finally {
        loading.value = false;
    }
}
watch([filters, () => catalog.version], load, { immediate: true });
watch(filters, (f) =>
    router.replace({ query: { mes: month.value, todos: allMonths.value ? '1' : undefined, cuenta: f.accountId, tarjeta: f.cardId, categoria: f.categoryId, q: f.q } })
);

const sourceOptions = computed(() => [
    { label: 'Cuentas', items: catalog.accounts.map((a) => ({ label: a.name, value: `acc:${a.id}` })) },
    { label: 'Tarjetas', items: catalog.cards.map((c) => ({ label: c.name, value: `card:${c.id}` })) }
]);

// Totales por moneda de gastos e ingresos.
const totals = computed(() => {
    const out = {};
    for (const t of rows.value) {
        if ((t.kind !== 'expense' && t.kind !== 'income') || t.adjustment) continue;
        out[t.currency] ??= { income: 0, expense: 0 };
        out[t.currency][t.kind] += t.amount;
    }
    return out;
});

function where(t) {
    if (t.kind === 'transfer') return `${t.accountName} → ${t.toAccountName}`;
    if (t.kind === 'card_payment') return `${t.accountName} → ${t.cardName}`;
    return t.cardName ?? t.accountName;
}

function open(t) {
    // Los pagos de tarjeta se ven y se borran desde su resumen.
    if (t.kind === 'card_payment') return router.push(`/tarjetas/${t.cardId}/${t.statementMonth}`);
    editing.value = t;
    dialog.value = true;
}
</script>

<template>
    <div class="flex flex-col gap-4">
        <MonthPicker v-if="!(allMonths && appliedSearch)" v-model="month" />
        <Message v-else severity="info" size="small" :closable="false">
            Buscando "{{ appliedSearch }}" en todos los meses · {{ rows.length }} resultados
        </Message>

        <div class="grid grid-cols-2 md:grid-cols-3 gap-2 md:gap-3 items-start">
            <Select v-model="source" :options="sourceOptions" optionLabel="label" optionValue="value" optionGroupLabel="label" optionGroupChildren="items" placeholder="Cuentas y tarjetas" showClear fluid />
            <CategorySelect v-model="categoryId" :kind="null" placeholder="Categorías" withNone />
            <div class="col-span-2 md:col-span-1 flex flex-col gap-1">
                <IconField>
                    <InputIcon class="pi pi-search" />
                    <InputText v-model="search" type="search" placeholder="Buscar descripción, categoría o monto" fluid @keyup.enter="appliedSearch = search" @blur="appliedSearch = search" />
                </IconField>
                <div class="flex items-center gap-2">
                    <ToggleSwitch v-model="allMonths" inputId="tx-all-months" />
                    <label for="tx-all-months" class="text-sm text-muted-color">Buscar en todos los meses</label>
                </div>
            </div>
        </div>

        <div v-if="Object.keys(totals).length" class="page-bar">
            <div class="stat-row">
                <template v-for="(t, cur) in totals" :key="cur">
                    <span v-if="t.income" class="stat-pill"><small>Entró ({{ cur }})</small><b class="text-green-600 dark:text-green-400">+{{ money(t.income, cur) }}</b></span>
                    <span v-if="t.expense" class="stat-pill"><small>Salió ({{ cur }})</small><b class="text-red-600 dark:text-red-400">−{{ money(t.expense, cur) }}</b></span>
                </template>
            </div>
        </div>

        <!-- Celular: lista por día -->
        <Card class="overflow-hidden md:hidden" :pt="{ body: { class: 'p-0!' } }">
            <template #content>
                <div v-if="loading && !rows.length" class="flex flex-col gap-3 p-4"><Skeleton v-for="i in 5" :key="i" height="3rem" /></div>
                <div v-else-if="!rows.length" class="text-center text-muted-color py-6 flex flex-col items-center gap-2"><Spot name="list" />No hay movimientos con estos filtros.</div>
                <TxCardList v-else :rows="rows" :accountId="accountId" class="pb-2" @open="open" />
            </template>
        </Card>

        <Card class="overflow-hidden hidden md:block" :pt="{ body: { class: 'p-0!' } }">
            <template #content>
                <DataTable :value="rows" :loading="loading" dataKey="id" rowHover paginator :rows="50" :alwaysShowPaginator="false" class="cursor-pointer" @row-click="open($event.data)">
                    <template #empty><div class="text-center text-muted-color py-6 flex flex-col items-center gap-2"><Spot name="list" />No hay movimientos con estos filtros.</div></template>
                    <Column field="date" header="Fecha" headerClass="w-24">
                        <template #body="{ data }"><span class="whitespace-nowrap">{{ shortDate(data.date) }}</span></template>
                    </Column>
                    <Column header="Descripción">
                        <template #body="{ data }">
                            <div class="flex flex-col gap-1">
                                <span class="flex items-center gap-2 flex-wrap">
                                    {{ data.description || data.categoryName || KIND_LABELS[data.kind] }}
                                    <Tag v-if="data.installmentTotal" :value="`${data.installmentNumber}/${data.installmentTotal}`" severity="secondary" />
                                </span>

                            </div>
                        </template>
                    </Column>
                    <Column header="Categoría">
                        <template #body="{ data }">
                            <span v-if="data.loanId" class="text-muted-color"><i class="pi pi-users text-xs mr-1" />Préstamo</span>
                            <span v-else-if="data.adjustment" class="text-muted-color"><i class="pi pi-sliders-h text-xs mr-1" />Ajuste</span>
                            <span v-else-if="data.kind === 'income' && data.cardId" class="text-muted-color"><i class="pi pi-replay text-xs mr-1" />Devolución</span>
                            <span v-else-if="data.categoryName" class="flex items-center gap-2"><CatDot :color="data.categoryColor" :emoji="data.categoryEmoji" />{{ categoryLabel(data.categoryName, data.categoryParentName) }}</span>
                            <span v-else-if="data.kind === 'transfer' || data.kind === 'card_payment'" class="text-muted-color">{{ KIND_LABELS[data.kind] }}</span>
                            <span v-else class="flex items-center gap-2 text-muted-color"><CatDot color="#94a3b8" />Sin categoría</span>
                        </template>
                    </Column>
                    <Column header="Cuenta / tarjeta">
                        <template #body="{ data }">
                            <span class="flex items-center gap-2"><i :class="data.cardId && data.kind !== 'card_payment' ? 'pi pi-credit-card' : 'pi pi-wallet'" class="text-muted-color" />{{ where(data) }}</span>
                        </template>
                    </Column>
                    <Column header="Monto" headerClass="text-right" bodyClass="text-right" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                        <template #body="{ data }"><TxAmount :tx="data" :accountId="accountId" /></template>
                    </Column>
                </DataTable>
            </template>
        </Card>

        <TransactionFormDialog v-model:visible="dialog" :transaction="editing" />
    </div>
</template>
