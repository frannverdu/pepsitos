<script setup>
import MonthPicker from '@/components/MonthPicker.vue';
import TransactionFormDialog from '@/components/TransactionFormDialog.vue';
import TxAmount from '@/components/TxAmount.vue';
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { currentMonth, KIND_LABELS, money, shortDate } from '@/utils/format';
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

const rows = ref([]);
const loading = ref(false);
const editing = ref(null);
const dialog = ref(false);

const filters = computed(() => {
    const [type, id] = (source.value ?? '').split(':');
    return {
        month: month.value,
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
        rows.value = await apiService.getTransactions(filters.value);
    } finally {
        loading.value = false;
    }
}
watch([filters, () => catalog.version], load, { immediate: true });
watch(filters, (f) =>
    router.replace({ query: { mes: f.month, cuenta: f.accountId, tarjeta: f.cardId, categoria: f.categoryId, q: f.q } })
);

const sourceOptions = computed(() => [
    { label: 'Cuentas', items: catalog.accounts.map((a) => ({ label: a.name, value: `acc:${a.id}` })) },
    { label: 'Tarjetas', items: catalog.cards.map((c) => ({ label: c.name, value: `card:${c.id}` })) }
]);

// Totales por moneda de gastos e ingresos.
const totals = computed(() => {
    const out = {};
    for (const t of rows.value) {
        if (t.kind !== 'expense' && t.kind !== 'income') continue;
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
        <MonthPicker v-model="month" />

        <div class="grid grid-cols-1 md:grid-cols-3 gap-3">
            <Select v-model="source" :options="sourceOptions" optionLabel="label" optionValue="value" optionGroupLabel="label" optionGroupChildren="items" placeholder="Todas las cuentas y tarjetas" showClear fluid />
            <Select v-model="categoryId" :options="catalog.categories" optionLabel="name" optionValue="id" placeholder="Todas las categorías" showClear filter fluid />
            <IconField>
                <InputIcon class="pi pi-search" />
                <InputText v-model="search" placeholder="Buscar" fluid @keyup.enter="appliedSearch = search" @blur="appliedSearch = search" />
            </IconField>
        </div>

        <div v-if="Object.keys(totals).length" class="flex flex-wrap gap-2">
            <Tag v-for="(t, cur) in totals" :key="cur" severity="secondary" class="amount">
                <span class="text-green-600 dark:text-green-400">+{{ money(t.income, cur) }}</span>
                <span class="mx-1">·</span>
                <span class="text-red-600 dark:text-red-400">−{{ money(t.expense, cur) }}</span>
            </Tag>
        </div>

        <Card class="overflow-hidden" :pt="{ body: { class: 'p-0!' } }">
            <template #content>
                <DataTable :value="rows" :loading="loading" dataKey="id" rowHover paginator :rows="50" :alwaysShowPaginator="false" class="cursor-pointer" @row-click="open($event.data)">
                    <template #empty><div class="text-center text-muted-color py-6">No hay movimientos con estos filtros.</div></template>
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
                                <small class="text-muted-color md:hidden">{{ [data.categoryName, where(data)].filter(Boolean).join(' · ') }}</small>
                            </div>
                        </template>
                    </Column>
                    <Column header="Categoría" headerClass="hidden md:table-cell" bodyClass="hidden md:table-cell">
                        <template #body="{ data }">
                            <span v-if="data.categoryName" class="flex items-center gap-2"><span class="w-2.5 h-2.5 rounded-full" :style="{ background: data.categoryColor }" />{{ data.categoryName }}</span>
                            <span v-else-if="data.kind === 'transfer' || data.kind === 'card_payment'" class="text-muted-color">{{ KIND_LABELS[data.kind] }}</span>
                        </template>
                    </Column>
                    <Column header="Cuenta / tarjeta" headerClass="hidden md:table-cell" bodyClass="hidden md:table-cell">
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
