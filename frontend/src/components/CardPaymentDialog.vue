<script setup>
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { useRates } from '@/service/rates';
import { money, monthName, toDateStr } from '@/utils/format';
import { computed, ref, watch } from 'vue';

// Pago de un resumen. Se paga una moneda por vez (por ejemplo, primero los pesos
// y después los dólares), desde cualquier cuenta.
const props = defineProps({ statement: { type: Object, required: true } });
const visible = defineModel('visible', { type: Boolean, default: false });
const emit = defineEmits(['saved']);

const { catalog, reload } = useCatalog();
const form = ref({});
const error = ref(null);
const saving = ref(false);

const card = computed(() => props.statement.card);
const currencies = computed(() => [...new Set([...Object.keys(props.statement.totals), card.value.currency])]);
const account = computed(() => catalog.accounts.find((a) => a.id === form.value.accountId));
const cross = computed(() => account.value && account.value.currency !== form.value.currency);
const accountOptions = computed(() => catalog.accounts.filter((a) => !a.archived).map((a) => ({ label: `${a.name} (${a.currency})`, value: a.id })));

// Pagar en otra moneda (ej. los dólares del resumen con pesos): se sugiere lo
// debitado con el dólar MEP del día, y se puede cambiar.
const { load: loadRates, factor } = useRates();
const debitedTouched = ref(false);
const rate = computed(() => (cross.value ? factor(form.value.currency, account.value.currency) : null));
watch([() => form.value.toAmount, () => form.value.accountId, () => form.value.currency, rate], () => {
    if (!cross.value || debitedTouched.value || !form.value.toAmount || !rate.value) return;
    form.value.amount = Math.round(form.value.toAmount * rate.value * 100) / 100;
});

// Pagar todo con pesos: la parte en dólares (u otra moneda) del resumen se cancela con los
// pesos que costaron esos consumos (los US$ 3,75 que salieron $ 6.160); lo cargado directo
// en dólares va al dólar MEP. Así se ve de una cuánto hay que depositar.
const includeOthers = ref(true);
function localFor(cur) {
    const local = card.value.currency;
    let foreign = 0;
    let inLocal = 0;
    for (const t of props.statement.items ?? []) {
        const sign = t.kind === 'income' ? -1 : 1;
        if (t.originalCurrency === cur && t.currency === local) {
            foreign += sign * t.originalAmount;
            inLocal += sign * t.amount;
        } else if (t.currency === cur && !t.originalCurrency) {
            const f = factor(cur, local);
            if (!f) return null;
            foreign += sign * t.amount;
            inLocal += sign * t.amount * f;
        }
    }
    const f = foreign > 0 ? inLocal / foreign : factor(cur, local);
    return f ? Math.round(balanceOf(cur) * f * 100) / 100 : null;
}
// Lo de otras monedas que se puede sumar al pago en la moneda de la tarjeta.
const others = computed(() => {
    const f = form.value;
    if (f.currency !== card.value.currency || !account.value || account.value.currency !== card.value.currency) return [];
    return currencies.value
        .filter((cur) => cur !== f.currency && balanceOf(cur))
        .map((cur) => ({ currency: cur, owed: balanceOf(cur), local: localFor(cur) }))
        .filter((o) => o.local);
});
const withOthers = computed(() => includeOthers.value && others.value.length > 0);
const depositTotal = computed(() => (form.value.toAmount ?? 0) + others.value.reduce((s, o) => s + o.local, 0));

function balanceOf(cur) {
    const b = props.statement.totals[cur]?.balance ?? 0;
    return b > 0 ? b : null;
}

function defaultAccount(cur) {
    const active = catalog.accounts.filter((a) => !a.archived);
    return (
        active.find((a) => a.currency === cur && a.id === card.value.payAccountId) ??
        active.find((a) => a.currency === cur) ??
        active.find((a) => a.id === card.value.payAccountId) ??
        active[0]
    )?.id;
}

watch(
    () => form.value.currency,
    (cur, old) => {
        if (!old || !visible.value) return;
        form.value.toAmount = balanceOf(cur);
        form.value.amount = null;
        form.value.accountId = defaultAccount(cur);
    }
);

async function save() {
    error.value = null;
    saving.value = true;
    const f = form.value;
    if (!f.toAmount && !withOthers.value) {
        saving.value = false;
        return (error.value = 'Ingresá el monto a cancelar');
    }
    if (cross.value && !f.amount) {
        saving.value = false;
        return (error.value = `Ingresá cuánto se debitó en ${account.value.currency}`);
    }
    try {
        const base = { kind: 'card_payment', cardId: card.value.id, statementMonth: props.statement.month, accountId: f.accountId, date: toDateStr(f.date) };
        if (f.toAmount) await apiService.createTransaction({ ...base, toCurrency: f.currency, toAmount: f.toAmount, amount: cross.value ? f.amount : f.toAmount });
        // Los dólares del resumen, pagados con los pesos que costaron.
        if (withOthers.value) {
            for (const o of others.value) await apiService.createTransaction({ ...base, toCurrency: o.currency, toAmount: o.owed, amount: o.local });
        }
        await reload();
        visible.value = false;
        emit('saved');
    } catch (err) {
        error.value = err.message;
    } finally {
        saving.value = false;
    }
}

// Al abrir (también si se monta ya abierto, como los diálogos que se cargan al usarlos).
watch(visible, (v) => {
    if (!v) return;
    error.value = null;
    const owed = Object.entries(props.statement.totals).find(([, t]) => t.balance > 0);
    const cur = owed?.[0] ?? card.value.currency;
    debitedTouched.value = false;
    includeOthers.value = true;
    form.value = { currency: cur, toAmount: balanceOf(cur), amount: null, accountId: defaultAccount(cur), date: new Date() };
    loadRates();
}, { immediate: true });
</script>

<template>
    <Dialog v-model:visible="visible" modal :header="`Pagar resumen de ${monthName(statement.month)}`" class="w-full max-w-md" :breakpoints="{ '575px': '100vw' }">
        <form class="flex flex-col gap-4" @submit.prevent="save">
            <div class="grid grid-cols-3 gap-3">
                <div class="col-span-2 flex flex-col gap-2">
                    <label for="pay-amount">Monto a cancelar</label>
                    <InputNumber inputId="pay-amount" v-model="form.toAmount" mode="decimal" locale="es-AR" :minFractionDigits="0" :maxFractionDigits="2" :min="0" fluid autofocus />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="pay-currency">Moneda</label>
                    <Select inputId="pay-currency" v-model="form.currency" :options="currencies" fluid />
                </div>
            </div>
            <div class="flex flex-col gap-2">
                <label for="pay-account">Pagado desde</label>
                <Select inputId="pay-account" v-model="form.accountId" :options="accountOptions" optionLabel="label" optionValue="value" fluid />
            </div>
            <div v-if="cross" class="flex flex-col gap-2">
                <label for="pay-debited">Debitado en {{ account.currency }}</label>
                <InputNumber inputId="pay-debited" v-model="form.amount" mode="decimal" locale="es-AR" :minFractionDigits="0" :maxFractionDigits="2" :min="0" fluid @input="debitedTouched = true" />
                <small class="text-muted-color">
                    {{ !debitedTouched && rate && form.amount ? `Calculado con el dólar MEP (${money(Math.max(rate, 1 / rate), 'ARS')}). Cambialo si te debitaron otro monto.` : 'Por ejemplo, pagar el saldo en dólares con pesos.' }}
                </small>
            </div>
            <div v-if="others.length" class="deposit-box">
                <label class="flex items-center gap-2 text-sm" for="pay-others">
                    <Checkbox v-model="includeOthers" inputId="pay-others" binary />
                    Pagar también {{ others.map((o) => money(o.owed, o.currency)).join(' y ') }} con pesos
                </label>
                <template v-if="withOthers">
                    <div class="flex items-baseline justify-between gap-3">
                        <span class="text-sm text-muted-color">Total a depositar</span>
                        <b class="amount text-xl">{{ money(depositTotal, form.currency) }}</b>
                    </div>
                    <small class="text-muted-color">
                        {{ money(form.toAmount ?? 0, form.currency) }} del resumen en {{ form.currency }}
                        <template v-for="o in others" :key="o.currency"> + {{ money(o.owed, o.currency) }} = {{ money(o.local, form.currency) }}</template>
                    </small>
                </template>
            </div>
            <div class="flex flex-col gap-2">
                <label for="pay-date">Fecha</label>
                <DatePicker inputId="pay-date" v-model="form.date" dateFormat="dd/mm/yy" showIcon iconDisplay="input" fluid />
            </div>
            <Message v-if="error" severity="error" size="small">{{ error }}</Message>
            <div class="flex gap-2 justify-end">
                <Button label="Cancelar" severity="secondary" outlined @click="visible = false" />
                <Button type="submit" label="Registrar pago" icon="pi pi-check" :loading="saving" />
            </div>
        </form>
    </Dialog>
</template>

<style scoped>
.deposit-box {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.75rem 0.9rem;
    border-radius: 0.9rem;
    border: 1px solid var(--p-content-border-color);
    background: color-mix(in srgb, var(--p-primary-color) 8%, var(--p-content-background));
}
</style>
