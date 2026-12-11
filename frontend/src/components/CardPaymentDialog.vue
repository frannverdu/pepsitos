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
    if (!f.toAmount) {
        saving.value = false;
        return (error.value = 'Ingresá el monto a cancelar');
    }
    if (cross.value && !f.amount) {
        saving.value = false;
        return (error.value = `Ingresá cuánto se debitó en ${account.value.currency}`);
    }
    try {
        await apiService.createTransaction({
            kind: 'card_payment',
            cardId: card.value.id,
            statementMonth: props.statement.month,
            accountId: f.accountId,
            toCurrency: f.currency,
            toAmount: f.toAmount,
            amount: cross.value ? f.amount : f.toAmount,
            date: toDateStr(f.date)
        });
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
