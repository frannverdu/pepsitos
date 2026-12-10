<script setup>
import { apiService } from '@/service/api';
import { checkBudget } from '@/service/budgetCheck';
import { useCatalog } from '@/service/catalog';
import { addMonths, CURRENCIES, fromDateStr, money, monthName, toDateStr } from '@/utils/format';
import { useConfirm } from 'primevue/useconfirm';
import { useToast } from 'primevue/usetoast';
import { computed, ref, watch } from 'vue';

// Alta y edición de gastos, ingresos y transferencias.
// `transaction`: el movimiento a editar. `defaults`: { cardId, accountId, kind } para el alta.
const props = defineProps({
    transaction: { type: Object, default: null },
    defaults: { type: Object, default: () => ({}) }
});
const visible = defineModel('visible', { type: Boolean, default: false });
const emit = defineEmits(['saved']);

const { catalog, reload } = useCatalog();
const toast = useToast();
const confirm = useConfirm();

const KINDS = [
    { label: 'Gasto', value: 'expense' },
    { label: 'Ingreso', value: 'income' },
    { label: 'Transferencia', value: 'transfer' }
];
const INSTALLMENTS = [1, 2, 3, 4, 5, 6, 9, 10, 12, 18, 24].map((n) => ({ label: n === 1 ? 'Sin cuotas' : `${n} cuotas`, value: n }));

const form = ref({});
const groupScope = ref(true);
const saving = ref(false);
const error = ref(null);

const editing = computed(() => Boolean(props.transaction));
const isGroup = computed(() => Boolean(props.transaction?.installmentGroup));

function reset() {
    error.value = null;
    filledFromSuggestion.value = null;
    groupScope.value = true;
    const t = props.transaction;
    if (t) {
        form.value = {
            kind: t.kind,
            source: t.cardId ? `card:${t.cardId}` : `acc:${t.accountId}`,
            toAccountId: t.toAccountId,
            amount: t.amount,
            toAmount: t.toAmount,
            currency: t.currency,
            date: fromDateStr(t.date),
            description: t.description,
            categoryId: t.categoryId,
            note: t.note ?? '',
            installments: 1,
            statementMonth: t.statementMonth
        };
        return;
    }
    const d = props.defaults;
    const activeCards = catalog.cards.filter((c) => !c.archived);
    const activeAccounts = catalog.accounts.filter((a) => !a.archived);
    const source = d.cardId ? `card:${d.cardId}` : d.accountId ? `acc:${d.accountId}` : activeCards[0] ? `card:${activeCards[0].id}` : activeAccounts[0] ? `acc:${activeAccounts[0].id}` : null;
    form.value = {
        kind: d.kind ?? 'expense',
        source,
        toAccountId: null,
        amount: null,
        toAmount: null,
        currency: null,
        date: new Date(),
        description: '',
        categoryId: null,
        note: '',
        installments: 1,
        statementMonth: null
    };
}
watch(visible, (v) => v && reset());

const sourceRef = computed(() => {
    const [type, id] = (form.value.source ?? '').split(':');
    return { type, id };
});
const card = computed(() => (sourceRef.value.type === 'card' ? catalog.cards.find((c) => c.id === sourceRef.value.id) : null));
const account = computed(() => (sourceRef.value.type === 'acc' ? catalog.accounts.find((a) => a.id === sourceRef.value.id) : null));
const toAccount = computed(() => catalog.accounts.find((a) => a.id === form.value.toAccountId));
const currency = computed(() => (card.value ? form.value.currency || card.value.currency : (account.value?.currency ?? 'ARS')));
const crossCurrency = computed(() => form.value.kind === 'transfer' && account.value && toAccount.value && account.value.currency !== toAccount.value.currency);

const keep = (item, id) => !item.archived || item.id === id;
const sourceOptions = computed(() => {
    const t = props.transaction;
    const accounts = catalog.accounts.filter((a) => keep(a, t?.accountId)).map((a) => ({ label: `${a.name} (${a.currency})`, value: `acc:${a.id}` }));
    if (form.value.kind === 'transfer') return [{ label: 'Cuentas', items: accounts }];
    const cards = catalog.cards.filter((c) => keep(c, t?.cardId)).map((c) => ({ label: c.name, value: `card:${c.id}`, card: true }));
    return [...(cards.length ? [{ label: 'Tarjetas', items: cards }] : []), { label: 'Cuentas', items: accounts }];
});
const toAccountOptions = computed(() =>
    catalog.accounts.filter((a) => keep(a, props.transaction?.toAccountId) && a.id !== account.value?.id).map((a) => ({ label: `${a.name} (${a.currency})`, value: a.id }))
);
const categoryKind = computed(() => (form.value.kind === 'income' ? 'income' : 'expense'));
const currencyOptions = computed(() => [...new Set([card.value?.currency, ...CURRENCIES].filter(Boolean))]);
const statementOptions = computed(() => {
    if (!card.value) return [];
    const now = card.value.currentStatement.month;
    const months = new Set([-2, -1, 0, 1, 2, 3].map((i) => addMonths(now, i)));
    if (form.value.statementMonth) months.add(form.value.statementMonth);
    return [...months].sort().map((m) => ({ label: monthName(m), value: m }));
});
const perInstallment = computed(() => (form.value.amount && form.value.installments > 1 ? form.value.amount / form.value.installments : null));

// Las transferencias son solo entre cuentas.
watch(
    () => form.value.kind,
    (kind, old) => {
        if (!old || editing.value) return;
        form.value.categoryId = null;
        if (kind === 'transfer' && sourceRef.value.type === 'card') {
            const first = catalog.accounts.find((a) => !a.archived);
            form.value.source = first ? `acc:${first.id}` : null;
        }
    }
);

// Al elegir una descripción anterior se completan categoría, origen y monto
// (solo lo que todavía está vacío o en su valor inicial; todo se puede cambiar).
const filledFromSuggestion = ref(null);
function pick(s) {
    const f = form.value;
    if (s.categoryId && catalog.categories.some((c) => c.id === s.categoryId && !c.archived)) f.categoryId = s.categoryId;
    if (!editing.value && f.kind !== 'transfer') {
        if (s.cardId && catalog.cards.some((c) => c.id === s.cardId && !c.archived)) f.source = `card:${s.cardId}`;
        else if (s.accountId && catalog.accounts.some((a) => a.id === s.accountId && !a.archived)) f.source = `acc:${s.accountId}`;
        if (s.cardId && s.currency) f.currency = s.currency;
    }
    if (!f.amount && s.lastAmount) f.amount = s.lastAmount;
    filledFromSuggestion.value = s;
}

async function save() {
    error.value = null;
    if (!form.value.amount) return (error.value = 'Ingresá un monto');
    saving.value = true;
    const f = form.value;
    try {
        if (editing.value) {
            const body = {
                description: f.description,
                categoryId: f.categoryId ?? null,
                note: f.note,
                amount: f.amount,
                date: toDateStr(f.date)
            };
            if (crossCurrency.value) body.toAmount = f.toAmount;
            if (card.value && f.statementMonth !== props.transaction.statementMonth) body.statementMonth = f.statementMonth;
            await apiService.updateTransaction(props.transaction.id, body, isGroup.value && groupScope.value ? 'group' : 'one');
        } else {
            const body = { kind: f.kind, date: toDateStr(f.date), description: f.description, amount: f.amount, note: f.note || undefined };
            if (f.kind === 'transfer') {
                Object.assign(body, { accountId: account.value?.id, toAccountId: f.toAccountId ?? undefined });
                if (crossCurrency.value) body.toAmount = f.toAmount;
            } else {
                if (f.categoryId) body.categoryId = f.categoryId;
                if (card.value) {
                    Object.assign(body, { cardId: card.value.id, currency: currency.value });
                    if (f.kind === 'expense' && f.installments > 1) body.installments = f.installments;
                    if (f.statementMonth) body.statementMonth = f.statementMonth;
                } else {
                    body.accountId = account.value?.id;
                }
            }
            await apiService.createTransaction(body);
            checkBudget(toast, body, catalog.categories);
        }
        await reload();
        toast.add({ severity: 'success', summary: 'Guardado', life: 2000 });
        visible.value = false;
        emit('saved');
    } catch (err) {
        error.value = err.message;
    } finally {
        saving.value = false;
    }
}

function remove() {
    const all = isGroup.value && groupScope.value;
    confirm.require({
        header: 'Borrar',
        message: all ? `¿Borrar las ${props.transaction.installmentTotal} cuotas de esta compra?` : '¿Borrar este movimiento?',
        icon: 'pi pi-trash',
        acceptProps: { label: 'Borrar', severity: 'danger' },
        rejectProps: { label: 'Cancelar', severity: 'secondary', outlined: true },
        accept: async () => {
            await apiService.deleteTransaction(props.transaction.id, all ? 'group' : 'one');
            await reload();
            visible.value = false;
            emit('saved');
        }
    });
}
</script>

<template>
    <Dialog v-model:visible="visible" modal :header="editing ? 'Editar movimiento' : 'Nuevo movimiento'" class="w-full max-w-lg" :breakpoints="{ '575px': '100vw' }">
        <form class="flex flex-col gap-4" @submit.prevent="save">
            <SelectButton v-if="!editing" v-model="form.kind" :options="KINDS" optionLabel="label" optionValue="value" :allowEmpty="false" fluid />

            <div class="grid grid-cols-3 gap-3">
                <div class="col-span-2 flex flex-col gap-2">
                    <label for="tx-amount">{{ card && form.kind === 'expense' && !editing ? 'Monto total' : 'Monto' }}</label>
                    <InputNumber inputId="tx-amount" v-model="form.amount" mode="decimal" locale="es-AR" :minFractionDigits="0" :maxFractionDigits="2" :min="0" fluid autofocus />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="tx-currency">Moneda</label>
                    <Select v-if="card && !editing" inputId="tx-currency" v-model="form.currency" :options="currencyOptions" :placeholder="card.currency" fluid />
                    <InputText v-else id="tx-currency" :modelValue="currency" disabled fluid />
                </div>
            </div>

            <div class="flex flex-col gap-2">
                <label for="tx-description">Descripción</label>
                <DescriptionInput v-if="form.kind !== 'transfer'" inputId="tx-description" v-model="form.description" :kind="form.kind" @pick="pick" />
                <InputText v-else id="tx-description" v-model="form.description" placeholder="Ej: Ahorro" fluid />
                <small v-if="filledFromSuggestion" class="text-muted-color">
                    <i class="pi pi-sparkles text-xs" /> Completado como la última vez. Podés cambiar lo que quieras.
                </small>
            </div>

            <template v-if="form.kind === 'transfer'">
                <div class="flex flex-col gap-2">
                    <label for="tx-from">Desde</label>
                    <Select inputId="tx-from" v-model="form.source" :options="sourceOptions" optionLabel="label" optionValue="value" optionGroupLabel="label" optionGroupChildren="items" :disabled="editing" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="tx-to">Hacia</label>
                    <Select inputId="tx-to" v-model="form.toAccountId" :options="toAccountOptions" optionLabel="label" optionValue="value" placeholder="Elegí una cuenta" :disabled="editing" fluid />
                </div>
                <div v-if="crossCurrency" class="flex flex-col gap-2">
                    <label for="tx-to-amount">Monto recibido en {{ toAccount.currency }}</label>
                    <InputNumber inputId="tx-to-amount" v-model="form.toAmount" mode="decimal" locale="es-AR" :minFractionDigits="0" :maxFractionDigits="2" :min="0" fluid />
                    <small v-if="form.amount && form.toAmount" class="text-muted-color">
                        Cotización: {{ (Math.max(form.amount, form.toAmount) / Math.min(form.amount, form.toAmount)).toLocaleString('es-AR', { maximumFractionDigits: 2 }) }}
                    </small>
                </div>
            </template>

            <template v-else>
                <div class="flex flex-col gap-2">
                    <label for="tx-source">{{ form.kind === 'income' ? 'Entra en' : 'Pagado con' }}</label>
                    <Select inputId="tx-source" v-model="form.source" :options="sourceOptions" optionLabel="label" optionValue="value" optionGroupLabel="label" optionGroupChildren="items" :disabled="editing" fluid>
                        <template #option="{ option }">
                            <i :class="option.card ? 'pi pi-credit-card' : 'pi pi-wallet'" class="mr-2 text-muted-color" />{{ option.label }}
                        </template>
                    </Select>
                </div>
                <div v-if="card" class="grid grid-cols-2 gap-3">
                    <div v-if="form.kind === 'expense' && !editing" class="flex flex-col gap-2">
                        <label for="tx-installments">Cuotas</label>
                        <Select inputId="tx-installments" v-model="form.installments" :options="INSTALLMENTS" optionLabel="label" optionValue="value" fluid />
                        <small v-if="perInstallment" class="text-muted-color">{{ form.installments }} × {{ money(perInstallment, currency) }}</small>
                    </div>
                    <div class="flex flex-col gap-2" :class="{ 'col-span-2': form.kind !== 'expense' || editing }">
                        <label for="tx-statement">{{ isGroup ? 'Resumen de esta cuota' : 'Resumen' }}</label>
                        <Select inputId="tx-statement" v-model="form.statementMonth" :options="statementOptions" optionLabel="label" optionValue="value" :placeholder="editing ? '' : 'Automático'" :showClear="!editing" fluid />
                    </div>
                </div>
                <div class="flex flex-col gap-2">
                    <label for="tx-category">Categoría</label>
                    <CategorySelect inputId="tx-category" v-model="form.categoryId" :kind="categoryKind" :keepId="transaction?.categoryId" />
                </div>
            </template>

            <div class="grid grid-cols-2 gap-3">
                <div class="flex flex-col gap-2">
                    <label for="tx-date">Fecha</label>
                    <DatePicker inputId="tx-date" v-model="form.date" dateFormat="dd/mm/yy" showIcon iconDisplay="input" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="tx-note">Nota</label>
                    <InputText id="tx-note" v-model="form.note" fluid />
                </div>
            </div>

            <div v-if="isGroup" class="flex items-start gap-2">
                <Checkbox inputId="tx-group" v-model="groupScope" binary />
                <label for="tx-group" class="text-sm">Aplicar a las {{ transaction.installmentTotal }} cuotas (descripción, categoría y nota; al borrar, se borran todas)</label>
            </div>

            <Message v-if="error" severity="error" size="small">{{ error }}</Message>

            <div class="flex gap-2 justify-end">
                <Button v-if="editing" label="Borrar" icon="pi pi-trash" severity="danger" text class="mr-auto" @click="remove" />
                <Button label="Cancelar" severity="secondary" outlined @click="visible = false" />
                <Button type="submit" label="Guardar" icon="pi pi-check" :loading="saving" />
            </div>
        </form>
    </Dialog>
</template>
