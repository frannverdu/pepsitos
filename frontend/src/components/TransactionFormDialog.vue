<script setup>
import { apiService } from '@/service/api';
import { checkBudget } from '@/service/budgetCheck';
import { useCatalog } from '@/service/catalog';
import { useAutoCategory } from '@/service/autoCategory';
import PriceHint from '@/components/PriceHint.vue';
import AmountInput from '@/components/AmountInput.vue';
import { useRates } from '@/service/rates';
import { deleteWithUndo } from '@/service/undo';
import { addMonths, CURRENCIES, fromDateStr, money, monthName, shortDate, toDateStr } from '@/utils/format';
import { useToast } from 'primevue/usetoast';
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

// Alta y edición de gastos, ingresos y transferencias.
// `transaction`: el movimiento a editar. `defaults`: { cardId, accountId, kind, refund } para el alta
// (refund: devolución en esa tarjeta; se abre desde la tarjeta o el resumen).
const props = defineProps({
    transaction: { type: Object, default: null },
    defaults: { type: Object, default: () => ({}) }
});
const visible = defineModel('visible', { type: Boolean, default: false });
const emit = defineEmits(['saved']);

const { catalog, reload } = useCatalog();
const toast = useToast();

const KINDS = [
    { label: 'Gasto', value: 'expense', icon: 'pi pi-arrow-up-right' },
    { label: 'Ingreso', value: 'income', icon: 'pi pi-arrow-down-left' },
    { label: 'Transferencia', value: 'transfer', icon: 'pi pi-arrow-right-arrow-left' }
];
const INSTALLMENTS = [1, 2, 3, 4, 5, 6, 9, 10, 12, 18, 24].map((n) => ({ label: n === 1 ? 'Sin cuotas' : `${n} cuotas`, value: n }));

const form = ref({});
const groupScope = ref(true);
const saving = ref(false);
const error = ref(null);

const editing = computed(() => Boolean(props.transaction));
const isGroup = computed(() => Boolean(props.transaction?.installmentGroup));

const router = useRouter();
// Los movimientos de un préstamo se cambian desde Préstamos.
const fromLoan = computed(() => Boolean(props.transaction?.loanId));
function goToLoans() {
    visible.value = false;
    router.push('/prestamos');
}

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
            amount: t.originalCurrency ? t.originalAmount : t.amount,
            toAmount: t.toAmount,
            currency: t.originalCurrency ?? t.currency,
            charged: t.originalCurrency ? t.amount : null,
            payIn: t.originalCurrency ? 'local' : 'same',
            date: fromDateStr(t.date),
            description: t.description,
            categoryId: t.categoryId,
            note: t.note ?? '',
            installments: 1,
            statementMonth: t.statementMonth,
            refund: t.kind === 'income' && Boolean(t.cardId),
            adjustment: Boolean(t.adjustment)
        };
        return;
    }
    const d = props.defaults;
    const activeCards = catalog.cards.filter((c) => !c.archived);
    const activeAccounts = catalog.accounts.filter((a) => !a.archived);
    // Sin cuenta o tarjeta indicada arranca en una cuenta, nunca en una tarjeta (sin cuentas, la primera tarjeta).
    const source = d.cardId ? `card:${d.cardId}` : d.accountId ? `acc:${d.accountId}` : activeAccounts[0] ? `acc:${activeAccounts[0].id}` : activeCards[0] ? `card:${activeCards[0].id}` : null;
    form.value = {
        kind: d.kind ?? 'expense',
        source,
        toAccountId: null,
        amount: null,
        toAmount: null,
        currency: null,
        // Gasto en otra moneda: lo que te cobraron y si la tarjeta lo cobra en esa moneda o en la suya.
        charged: null,
        payIn: 'same',
        date: new Date(),
        description: '',
        categoryId: null,
        note: '',
        installments: 1,
        statementMonth: null,
        // En tarjeta no hay ingresos: lo que entra es una devolución (resta en el resumen).
        refund: Boolean(d.refund && d.cardId),
        // Ajuste: mueve el saldo pero no cuenta como gasto ni ingreso.
        adjustment: false
    };
    // Sin cuenta o tarjeta indicada, se propone la cuenta del último gasto o ingreso (si fue con tarjeta, no).
    if (!d.cardId && !d.accountId) {
        const initial = form.value;
        apiService
            .getQuick(initial.kind === 'income' ? 'income' : 'expense')
            .then((q) => {
                const l = q?.last;
                if (form.value !== initial || initial.source !== source || !l) return;
                const key = l.accountId ? `acc:${l.accountId}` : null;
                const ok = activeAccounts.some((a) => a.id === l.accountId);
                if (key && ok) initial.source = key;
            })
            .catch(() => {});
    }
}
const sourceRef = computed(() => {
    const [type, id] = (form.value.source ?? '').split(':');
    return { type, id };
});
const card = computed(() => (sourceRef.value.type === 'card' ? catalog.cards.find((c) => c.id === sourceRef.value.id) : null));
const account = computed(() => (sourceRef.value.type === 'acc' ? catalog.accounts.find((a) => a.id === sourceRef.value.id) : null));
const toAccount = computed(() => catalog.accounts.find((a) => a.id === form.value.toAccountId));
// `currency`: la del precio. `chargeCurrency`: la que se cobra (la de la cuenta; en
// tarjeta, la del precio o la de la tarjeta si la cobra en su moneda).
const currency = computed(() => form.value.currency || card.value?.currency || account.value?.currency || 'ARS');
const chargeCurrency = computed(() => {
    if (account.value) return account.value.currency;
    if (card.value) return form.value.payIn === 'local' ? card.value.currency : currency.value;
    return currency.value;
});
const converting = computed(() => form.value.kind !== 'transfer' && currency.value !== chargeCurrency.value);
const canPayLocal = computed(() => card.value && currency.value !== card.value.currency && form.value.kind !== 'transfer');

// Sugerencia de lo cobrado con la última cotización cargada (se puede cambiar).
const { load: loadRates, factor: rateFactor, rates } = useRates();
const chargedTouched = ref(false);
const factor = computed(() => (rates.value ? rateFactor(currency.value, chargeCurrency.value) : null));
watch([() => form.value.amount, currency, chargeCurrency, factor], () => {
    if (!converting.value || chargedTouched.value || !form.value.amount || !factor.value) return;
    form.value.charged = Math.round(form.value.amount * factor.value * 100) / 100;
});
const shownRate = computed(() => {
    const f = form.value;
    if (!converting.value || !f.amount || !f.charged) return null;
    return (Math.max(f.amount, f.charged) / Math.min(f.amount, f.charged)).toLocaleString('es-AR', { maximumFractionDigits: 2 });
});
const crossCurrency = computed(() => form.value.kind === 'transfer' && account.value && toAccount.value && account.value.currency !== toAccount.value.currency);

const keep = (item, id) => !item.archived || item.id === id;
const sourceOptions = computed(() => {
    const t = props.transaction;
    const accounts = catalog.accounts.filter((a) => keep(a, t?.accountId)).map((a) => ({ label: `${a.name} (${a.currency})`, value: `acc:${a.id}` }));
    if (form.value.kind === 'transfer') return [{ label: 'Cuentas', items: accounts }];
    // A una tarjeta no le entra plata: el ingreso va a una cuenta (la devolución se carga como gasto → devolución).
    if (form.value.kind === 'income' && !(editing.value && t?.cardId)) return [{ label: 'Cuentas', items: accounts }];
    const cards = catalog.cards.filter((c) => keep(c, t?.cardId)).map((c) => ({ label: c.name, value: `card:${c.id}`, card: true }));
    // Una devolución es siempre en una tarjeta.
    if (form.value.refund && !editing.value) return [{ label: 'Tarjetas', items: cards }];
    return [...(cards.length ? [{ label: 'Tarjetas', items: cards }] : []), { label: 'Cuentas', items: accounts }];
});
const toAccountOptions = computed(() =>
    catalog.accounts.filter((a) => keep(a, props.transaction?.toAccountId) && a.id !== account.value?.id).map((a) => ({ label: `${a.name} (${a.currency})`, value: a.id }))
);
const categoryKind = computed(() => (form.value.kind === 'income' ? 'income' : 'expense'));
const isRefund = computed(() => Boolean(card.value) && Boolean(form.value.refund));
// Color del formulario: rojo si sale plata, verde si entra (también una devolución), violeta si solo se mueve.
const tone = computed(() => (isRefund.value || form.value.kind === 'income' ? 'in' : form.value.kind === 'expense' ? 'out' : 'move'));
const saveLabel = computed(() => {
    if (editing.value || isRefund.value) return 'Guardar';
    if (isAdjustment.value) return 'Guardar ajuste';
    return { expense: 'Guardar gasto', income: 'Guardar ingreso' }[form.value.kind] ?? 'Guardar';
});
// Fechas rápidas: hoy, ayer y anteayer; cualquier otra se elige del calendario.
const dayStr = (d) => (d ? toDateStr(d) : '');
const sameDay = (a, b) => dayStr(a) === dayStr(b);
const quickDates = computed(() => {
    void visible.value; // se recalcula al abrir (por si cambió el día)
    return ['Hoy', 'Ayer', 'Anteayer'].map((label, i) => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() - i);
        return { label, date: d };
    });
});
const quickDate = computed(() => quickDates.value.some((q) => sameDay(q.date, form.value.date)));
// La nota y el ajuste se usan poco: la nota se abre con un toque.
const noteOpen = ref(false);
const showNote = computed(() => noteOpen.value || Boolean(form.value.note));
const canAdjust = computed(() => form.value.kind !== 'transfer' && !isRefund.value && !(editing.value && isGroup.value));
const amountLabel = computed(() =>
    converting.value ? 'Precio' : isRefund.value ? 'Te devolvieron' : card.value && form.value.kind === 'expense' && !editing.value ? 'Monto total' : form.value.kind === 'income' ? 'Cuánto entró' : 'Monto'
);
const isAdjustment = computed(() => (form.value.kind === 'expense' || form.value.kind === 'income') && Boolean(form.value.adjustment) && !isRefund.value);
// Categoría automática y último precio (solo al cargar uno nuevo).
const autoCat = useAutoCategory(form, categoryKind, { enabled: () => !editing.value && form.value.kind !== 'transfer' });
const currencyOptions = computed(() => [...new Set([card.value?.currency, account.value?.currency, ...CURRENCIES].filter(Boolean))]);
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
        form.value.refund = false;
        form.value.adjustment = false;
        if (kind === 'transfer') form.value.currency = null;
        if (kind !== 'expense' && sourceRef.value.type === 'card') {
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
    if (converting.value && !form.value.charged) return (error.value = `Ingresá cuánto te cobraron en ${chargeCurrency.value}`);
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
            if (Boolean(f.adjustment) !== Boolean(props.transaction.adjustment)) body.adjustment = Boolean(f.adjustment);
            if (isAdjustment.value) body.categoryId = null;
            if (crossCurrency.value) body.toAmount = f.toAmount;
            if (account.value && (f.kind === 'expense' || f.kind === 'income')) {
                // En cuenta se puede cambiar la moneda del precio (ej. pasar a US$ un gasto fijo).
                const was = props.transaction.originalCurrency ?? null;
                const now = converting.value ? currency.value : null;
                if (now) Object.assign(body, { amount: f.charged, originalAmount: f.amount });
                if (now !== was) body.originalCurrency = now;
            } else if (props.transaction.originalCurrency) Object.assign(body, { amount: f.charged, originalAmount: f.amount });
            if (card.value && f.statementMonth !== props.transaction.statementMonth) body.statementMonth = f.statementMonth;
            await apiService.updateTransaction(props.transaction.id, body, isGroup.value && groupScope.value ? 'group' : 'one');
        } else {
            const body = { kind: isRefund.value ? 'income' : f.kind, date: toDateStr(f.date), description: f.description, amount: f.amount, note: f.note || undefined };
            if (f.kind === 'transfer') {
                Object.assign(body, { accountId: account.value?.id, toAccountId: f.toAccountId ?? undefined });
                if (crossCurrency.value) body.toAmount = f.toAmount;
            } else {
                if (f.categoryId && !isRefund.value && !isAdjustment.value) body.categoryId = f.categoryId;
                if (isAdjustment.value) body.adjustment = true;
                if (converting.value) Object.assign(body, { amount: f.charged, originalAmount: f.amount, originalCurrency: currency.value });
                if (card.value) {
                    Object.assign(body, { cardId: card.value.id, currency: chargeCurrency.value });
                    if (f.kind === 'expense' && !isRefund.value && !isAdjustment.value && f.installments > 1) body.installments = f.installments;
                    if (f.statementMonth) body.statementMonth = f.statementMonth;
                } else {
                    body.accountId = account.value?.id;
                }
            }
            await apiService.createTransaction(body);
            checkBudget(toast, body, catalog.categories);
        }
        await reload();
        toast.add({ severity: 'success', summary: isRefund.value && !editing.value ? 'Devolución cargada' : isAdjustment.value && !editing.value ? 'Ajuste cargado' : 'Guardado', life: 2000 });
        visible.value = false;
        emit('saved');
    } catch (err) {
        error.value = err.message;
    } finally {
        saving.value = false;
    }
}

// Borra sin preguntar y deja unos segundos para deshacer.
function remove() {
    const t = props.transaction;
    const all = isGroup.value && groupScope.value;
    visible.value = false;
    deleteWithUndo({
        key: all ? `g:${t.installmentGroup}` : t.id,
        message: all ? `Borraste las ${t.installmentTotal} cuotas` : `Borraste ${t.description ? `"${t.description}"` : 'el movimiento'}`,
        run: () => apiService.deleteTransaction(t.id, all ? 'group' : 'one'),
        onDone: async () => {
            await reload();
            emit('saved');
        },
        toast
    });
}

// Al abrir (también si se monta ya abierto, como los diálogos que se cargan al usarlos).
watch(visible, (v) => {
    if (!v) return;
    noteOpen.value = false;
    reset();
    autoCat.reset();
    chargedTouched.value = Boolean(props.transaction?.originalCurrency);
    loadRates();
}, { immediate: true });
</script>

<template>
    <Dialog v-model:visible="visible" modal :header="fromLoan ? 'Préstamo' : editing ? (isRefund ? 'Editar devolución' : 'Editar movimiento') : isRefund ? `Devolución en ${card.name}` : 'Nuevo movimiento'" class="w-full max-w-lg" :breakpoints="{ '575px': '100vw' }">
        <div v-if="fromLoan" class="flex flex-col gap-4">
            <div class="flex items-center gap-3">
                <span class="flex items-center justify-center w-10 h-10 rounded-full bg-emphasis shrink-0"><i class="pi pi-users" /></span>
                <div class="flex-1 min-w-0">
                    <div class="font-semibold truncate">{{ transaction.description }}</div>
                    <div class="text-sm text-muted-color amount">{{ money(transaction.amount, transaction.currency) }} · {{ shortDate(transaction.date) }}</div>
                </div>
            </div>
            <Message severity="info" size="small">Este movimiento es de un préstamo. Para cambiarlo o borrarlo, andá a Préstamos: así el saldo pendiente queda bien.</Message>
            <div class="flex justify-end gap-2">
                <Button label="Cerrar" severity="secondary" outlined @click="visible = false" />
                <Button label="Ir a Préstamos" icon="pi pi-arrow-right" iconPos="right" @click="goToLoans" />
            </div>
        </div>
        <form v-else class="tx-form flex flex-col gap-3.5 sm:gap-4" :class="`tone-${tone}`" @submit.prevent="save">
            <SelectButton v-if="!editing && !isRefund" v-model="form.kind" :options="KINDS" optionLabel="label" optionValue="value" :allowEmpty="false" fluid class="kind-pick">
                <template #option="{ option }"><i :class="option.icon" class="text-xs" aria-hidden="true" />{{ option.label }}</template>
            </SelectButton>

            <div class="amount-hero">
                <label for="tx-amount" class="amount-label text-sm font-medium">{{ amountLabel }}</label>
                <AmountInput inputId="tx-amount" v-model="form.amount" :label="converting ? 'Precio' : 'Monto'" :currency="converting ? form.currency : currency" autofocus big />
                <Select
                    v-if="(card && !editing) || (account && form.kind !== 'transfer' && form.kind !== 'card_payment')"
                    inputId="tx-currency"
                    v-model="form.currency"
                    :options="currencyOptions"
                    :placeholder="card?.currency ?? account?.currency"
                    size="small"
                    aria-label="Moneda"
                    class="cur-pill"
                />
                <span v-else class="text-sm text-muted-color font-medium">{{ currency }}</span>
            </div>

            <div class="flex flex-col gap-2">
                <label for="tx-description">Descripción</label>
                <DescriptionInput v-if="form.kind !== 'transfer'" inputId="tx-description" v-model="form.description" :kind="form.kind" @pick="pick" />
                <InputText v-else id="tx-description" v-model="form.description" placeholder="Ej: Ahorro" fluid />
                <PriceHint v-if="!editing && form.kind !== 'transfer'" :price="autoCat.price.value" :canUse="!form.amount" @use="(l) => (form.amount = l.amount)" />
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
                    <AmountInput inputId="tx-to-amount" v-model="form.toAmount" label="Llega" />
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
                <div v-if="canPayLocal && !editing && !isRefund" class="flex flex-col gap-2">
                    <label>Te lo cobran</label>
                    <SelectButton v-model="form.payIn" :options="[{ label: `En ${currency}`, value: 'same' }, { label: `En ${card.currency}`, value: 'local' }]" optionLabel="label" optionValue="value" :allowEmpty="false" fluid />
                </div>
                <div v-if="converting" class="convert-box">
                    <label for="tx-charged" class="text-sm font-medium">{{ form.kind === 'income' || isRefund ? 'Te acreditaron' : 'Te cobraron' }} en {{ chargeCurrency }}</label>
                    <AmountInput inputId="tx-charged" v-model="form.charged" label="Te cobraron" :currency="chargeCurrency" @input="chargedTouched = true" />
                    <small class="text-muted-color">
                        <template v-if="shownRate">{{ money(form.amount, currency) }} a {{ shownRate }} · </template>
                        Se descuenta en {{ chargeCurrency }}{{ !chargedTouched && factor ? ', calculado con el dólar MEP' : '' }}
                    </small>
                </div>
                <div v-if="card" class="grid grid-cols-2 gap-3">
                    <div v-if="form.kind === 'expense' && !editing && !isRefund && !isAdjustment" class="flex flex-col gap-2">
                        <label for="tx-installments">Cuotas</label>
                        <Select inputId="tx-installments" v-model="form.installments" :options="INSTALLMENTS" optionLabel="label" optionValue="value" fluid />
                        <small v-if="perInstallment" class="text-muted-color">{{ form.installments }} × {{ money(perInstallment, currency) }}</small>
                    </div>
                    <div class="flex flex-col gap-2" :class="{ 'col-span-2': form.kind !== 'expense' || editing || isRefund || isAdjustment }">
                        <label for="tx-statement">{{ isGroup ? 'Resumen de esta cuota' : 'Resumen' }}</label>
                        <Select inputId="tx-statement" v-model="form.statementMonth" :options="statementOptions" optionLabel="label" optionValue="value" :placeholder="editing ? '' : 'Automático'" :showClear="!editing" fluid />
                    </div>
                </div>
                <div v-if="!isRefund && !isAdjustment" class="flex flex-col gap-2">
                    <label for="tx-category" class="flex items-center gap-2">Categoría<span v-if="autoCat.auto.value" class="auto-tag"><i class="pi pi-sparkles" /> Elegida por la descripción</span></label>
                    <CategorySelect inputId="tx-category" v-model="form.categoryId" :kind="categoryKind" :keepId="transaction?.categoryId" />
                </div>
            </template>

            <div class="flex flex-col gap-2">
                <label for="tx-date">Fecha</label>
                <div class="date-chips">
                    <button v-for="q in quickDates" :key="q.label" type="button" class="date-chip" :class="{ on: sameDay(form.date, q.date) }" @click="form.date = q.date">{{ q.label }}</button>
                    <DatePicker
                        inputId="tx-date"
                        :modelValue="quickDate ? null : form.date"
                        dateFormat="dd/mm/yy"
                        :manualInput="false"
                        placeholder="Otra fecha"
                        showIcon
                        iconDisplay="input"
                        class="date-other"
                        :class="{ on: !quickDate }"
                        @update:modelValue="(d) => d && (form.date = d)"
                    />
                </div>
            </div>

            <div v-if="showNote" class="flex flex-col gap-2">
                <label for="tx-note">Nota</label>
                <InputText id="tx-note" v-model="form.note" fluid />
            </div>

            <div v-if="(canAdjust || !showNote)" class="flex flex-col gap-3">
                <label v-if="canAdjust" class="switch-row" for="tx-adjust">
                    <span class="flex-1 min-w-0">
                        <span class="block text-sm font-medium">Es un ajuste</span>
                        <small class="text-muted-color">{{ form.kind === 'income' ? 'Suma al saldo sin contar como ingreso' : 'Resta del saldo sin contar como gasto' }}</small>
                    </span>
                    <ToggleSwitch v-model="form.adjustment" inputId="tx-adjust" />
                </label>
                <Button v-if="!showNote" label="Agregar nota" icon="pi pi-plus" text size="small" class="self-start -ml-2" @click="noteOpen = true" />
            </div>

            <div v-if="isGroup" class="flex items-start gap-2">
                <Checkbox inputId="tx-group" v-model="groupScope" binary />
                <label for="tx-group" class="text-sm">Aplicar a las {{ transaction.installmentTotal }} cuotas (descripción, categoría y nota; al borrar, se borran todas)</label>
            </div>

            <Message v-if="error" severity="error" size="small">{{ error }}</Message>

            <div class="flex gap-2 justify-end">
                <Button v-if="editing" label="Borrar" icon="pi pi-trash" severity="danger" text class="mr-auto" @click="remove" />
                <Button label="Cancelar" severity="secondary" outlined @click="visible = false" />
                <Button type="submit" :label="saveLabel" icon="pi pi-check" :loading="saving" />
            </div>
        </form>
    </Dialog>
</template>

<style scoped>
/* --tone: texto y tintes. --tone-fill: fondo con letra blanca. */
.tx-form {
    --tone: var(--p-primary-color);
    --tone-fill: var(--p-primary-600);
}
.tx-form.tone-out {
    --tone: var(--p-red-600);
    --tone-fill: var(--p-red-600);
}
.tx-form.tone-in {
    --tone: var(--p-green-700);
    --tone-fill: var(--p-green-700);
}
.app-dark .tx-form.tone-out {
    --tone: var(--p-red-400);
}
.app-dark .tx-form.tone-in {
    --tone: var(--p-green-400);
}
.kind-pick :deep(.p-togglebutton-checked .p-togglebutton-content) {
    background: var(--tone-fill);
    color: #fff;
}
.amount-label {
    color: var(--tone);
}
.amount-hero :deep(.amount-big.amount-field),
.amount-hero :deep(.amount-big .p-inputnumber-input) {
    color: var(--tone);
    border-bottom-color: color-mix(in srgb, var(--tone) 45%, transparent);
}
.amount-hero :deep(.amount-big.amount-field.focus),
.amount-hero :deep(.amount-big .p-inputnumber-input:focus) {
    border-bottom-color: var(--tone);
}
.amount-hero {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.35rem;
    padding: 0.75rem;
    border-radius: 1rem;
    background: color-mix(in srgb, var(--tone) 9%, transparent);
    transition: background 0.15s;
}
.amount-hero :deep(.amount-big) {
    max-width: 18rem;
}
.cur-pill {
    border-radius: 999px;
    min-width: 5.5rem;
}
.date-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
}
.date-chip {
    font: inherit;
    font-size: 0.9rem;
    padding: 0.45rem 0.95rem;
    border-radius: 999px;
    border: 1px solid var(--p-content-border-color);
    background: transparent;
    color: var(--p-text-color);
    cursor: pointer;
    transition:
        background 0.15s,
        border-color 0.15s,
        color 0.15s;
}
.date-chip.on {
    background: var(--p-primary-600);
    border-color: var(--p-primary-600);
    color: #fff;
    font-weight: 600;
}
.date-other {
    flex: 1;
    min-width: 8.5rem;
}
.date-other :deep(.p-datepicker-input) {
    border-radius: 999px;
    padding-block: 0.45rem;
    cursor: pointer;
}
.date-other.on :deep(.p-datepicker-input) {
    border-color: var(--p-primary-color);
    color: var(--p-primary-color);
    font-weight: 600;
}
.switch-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    cursor: pointer;
}
.convert-box {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.85rem;
    border-radius: 1rem;
    background: color-mix(in srgb, var(--p-primary-color) 8%, transparent);
    border: 1px dashed color-mix(in srgb, var(--p-primary-color) 35%, transparent);
}
</style>
