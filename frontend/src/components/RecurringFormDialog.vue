<script setup>
import CategorySelect from '@/components/CategorySelect.vue';
import DescriptionInput from '@/components/DescriptionInput.vue';
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { CURRENCIES, FREQUENCIES, fromDateStr, toDateStr } from '@/utils/format';
import { useConfirm } from 'primevue/useconfirm';
import { useToast } from 'primevue/usetoast';
import { computed, ref, watch } from 'vue';

// Alta y edición de un gasto o ingreso fijo (alquiler, sueldo, suscripción en dólares...).
const props = defineProps({ recurring: { type: Object, default: null } });
const visible = defineModel('visible', { type: Boolean, default: false });
const emit = defineEmits(['saved']);

const { catalog } = useCatalog();
const toast = useToast();
const confirm = useConfirm();

const KINDS = [
    { label: 'Gasto', value: 'expense' },
    { label: 'Ingreso', value: 'income' }
];
const form = ref({});
const saving = ref(false);
const error = ref(null);
const editing = computed(() => Boolean(props.recurring));

const sourceRef = computed(() => {
    const [type, id] = (form.value.source ?? '').split(':');
    return { type, id };
});
const card = computed(() => (sourceRef.value.type === 'card' ? catalog.cards.find((c) => c.id === sourceRef.value.id) : null));
const account = computed(() => (sourceRef.value.type === 'acc' ? catalog.accounts.find((a) => a.id === sourceRef.value.id) : null));
const ownCurrency = computed(() => card.value?.currency ?? account.value?.currency ?? 'ARS');
const currency = computed(() => form.value.currency || ownCurrency.value);
const sourceOptions = computed(() => {
    const accounts = catalog.accounts.filter((a) => !a.archived).map((a) => ({ label: `${a.name} (${a.currency})`, value: `acc:${a.id}` }));
    if (form.value.kind === 'income') return [{ label: 'Cuentas', items: accounts }];
    const cards = catalog.cards.filter((c) => !c.archived).map((c) => ({ label: c.name, value: `card:${c.id}`, card: true }));
    return [...(cards.length ? [{ label: 'Tarjetas', items: cards }] : []), { label: 'Cuentas', items: accounts }];
});
const currencyOptions = computed(() => [...new Set([ownCurrency.value, ...CURRENCIES].filter(Boolean))]);
// Precio en otra moneda pagado desde una cuenta: se convierte al cargarlo.
const converts = computed(() => Boolean(account.value) && currency.value !== account.value.currency);

watch(
    () => form.value.kind,
    (kind, old) => {
        if (!old) return;
        form.value.categoryId = null;
        if (kind === 'income' && card.value) {
            const a = catalog.accounts.find((x) => !x.archived);
            form.value.source = a ? `acc:${a.id}` : null;
        }
    }
);

function pick(s) {
    if (s.categoryId) form.value.categoryId = s.categoryId;
    if (s.cardId && catalog.cards.some((c) => c.id === s.cardId)) form.value.source = `card:${s.cardId}`;
    else if (s.accountId && catalog.accounts.some((a) => a.id === s.accountId)) form.value.source = `acc:${s.accountId}`;
    if (s.cardId && s.currency) form.value.currency = s.currency;
    if (!form.value.amount) form.value.amount = s.lastAmount;
}

async function save() {
    error.value = null;
    const f = form.value;
    if (!f.amount) return (error.value = 'Ingresá un monto');
    if (!f.description) return (error.value = 'Poné una descripción');
    if (!f.source) return (error.value = 'Elegí una cuenta o tarjeta');
    const body = {
        kind: f.kind,
        description: f.description,
        amount: f.amount,
        accountId: account.value?.id ?? null,
        cardId: card.value?.id ?? null,
        categoryId: f.categoryId ?? null,
        frequency: f.frequency,
        interval: f.interval,
        nextDate: toDateStr(f.nextDate),
        endDate: toDateStr(f.endDate),
        autoCreate: f.autoCreate,
        note: f.note
    };
    body.currency = currency.value;
    if (editing.value) body.active = f.active;
    saving.value = true;
    try {
        if (editing.value) await apiService.updateRecurring(props.recurring.id, body);
        else await apiService.createRecurring(body);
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
    confirm.require({
        header: 'Borrar gasto fijo',
        message: `¿Borrar ${props.recurring.description}? Los movimientos que ya se cargaron quedan.`,
        icon: 'pi pi-trash',
        acceptProps: { label: 'Borrar', severity: 'danger' },
        rejectProps: { label: 'Cancelar', severity: 'secondary', outlined: true },
        accept: async () => {
            await apiService.deleteRecurring(props.recurring.id);
            visible.value = false;
            emit('saved');
        }
    });
}

// Al abrir (también si se monta ya abierto, como los diálogos que se cargan al usarlos).
watch(visible, (v) => {
    if (!v) return;
    error.value = null;
    const r = props.recurring;
    const firstCard = catalog.cards.find((c) => !c.archived);
    const firstAccount = catalog.accounts.find((a) => !a.archived);
    form.value = r
        ? {
              kind: r.kind,
              description: r.description,
              amount: r.amount,
              currency: r.currency,
              source: r.cardId ? `card:${r.cardId}` : `acc:${r.accountId}`,
              categoryId: r.categoryId,
              frequency: r.frequency,
              interval: r.interval,
              nextDate: fromDateStr(r.nextDate),
              endDate: fromDateStr(r.endDate),
              autoCreate: r.autoCreate,
              active: r.active,
              note: r.note ?? ''
          }
        : {
              kind: 'expense',
              description: '',
              amount: null,
              currency: null,
              source: firstCard ? `card:${firstCard.id}` : firstAccount ? `acc:${firstAccount.id}` : null,
              categoryId: null,
              frequency: 'monthly',
              interval: 1,
              nextDate: new Date(),
              endDate: null,
              autoCreate: true,
              active: true,
              note: ''
          };
}, { immediate: true });
</script>

<template>
    <Dialog v-model:visible="visible" modal :header="editing ? 'Editar gasto fijo' : 'Nuevo gasto fijo'" class="w-full max-w-lg" :breakpoints="{ '575px': '100vw' }">
        <form class="flex flex-col gap-4" @submit.prevent="save">
            <SelectButton v-model="form.kind" :options="KINDS" optionLabel="label" optionValue="value" :allowEmpty="false" fluid />

            <div class="flex flex-col gap-2">
                <label for="rec-desc">Descripción</label>
                <DescriptionInput inputId="rec-desc" v-model="form.description" :kind="form.kind" placeholder="Ej: Alquiler, Netflix, Sueldo" @pick="pick" />
            </div>

            <div class="grid grid-cols-3 gap-3">
                <div class="col-span-2 flex flex-col gap-2">
                    <label for="rec-amount">Monto</label>
                    <InputNumber inputId="rec-amount" v-model="form.amount" mode="decimal" locale="es-AR" :minFractionDigits="0" :maxFractionDigits="2" :min="0" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="rec-cur">Moneda</label>
                    <Select inputId="rec-cur" :modelValue="currency" :options="currencyOptions" fluid @update:modelValue="(v) => (form.currency = v)" />
                </div>
            </div>

            <div class="flex flex-col gap-2">
                <label for="rec-source">{{ form.kind === 'income' ? 'Entra en' : 'Se paga con' }}</label>
                <Select inputId="rec-source" v-model="form.source" :options="sourceOptions" optionLabel="label" optionValue="value" optionGroupLabel="label" optionGroupChildren="items" placeholder="Elegí una cuenta o tarjeta" fluid>
                    <template #option="{ option }"><i :class="option.card ? 'pi pi-credit-card' : 'pi pi-wallet'" class="mr-2 text-muted-color" />{{ option.label }}</template>
                </Select>
                <small v-if="card" class="text-muted-color">Ideal para suscripciones en dólares: se cargan en la moneda que elijas.</small>
                <small v-if="converts" class="text-muted-color"><i class="pi pi-sync text-xs mr-1" />Se descuenta en {{ account.currency }} con el dólar MEP del día en que se carga.</small>
                </div>

            <div class="flex flex-col gap-2">
                <label for="rec-cat">Categoría</label>
                <CategorySelect inputId="rec-cat" v-model="form.categoryId" :kind="form.kind" />
            </div>

            <div class="grid grid-cols-2 gap-3">
                <div class="flex flex-col gap-2">
                    <label for="rec-freq">Se repite</label>
                    <Select inputId="rec-freq" v-model="form.frequency" :options="FREQUENCIES" optionLabel="label" optionValue="value" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="rec-int">Cada</label>
                    <InputNumber inputId="rec-int" v-model="form.interval" :min="1" :max="24" showButtons buttonLayout="horizontal" :suffix="form.frequency === 'monthly' ? ' mes(es)' : form.frequency === 'yearly' ? ' año(s)' : ' semana(s)'" fluid>
                        <template #incrementbuttonicon><span class="pi pi-plus" /></template>
                        <template #decrementbuttonicon><span class="pi pi-minus" /></template>
                    </InputNumber>
                </div>
            </div>

            <div class="grid grid-cols-2 gap-3">
                <div class="flex flex-col gap-2">
                    <label for="rec-next">{{ editing ? 'Próxima vez' : 'Primera vez' }}</label>
                    <DatePicker inputId="rec-next" v-model="form.nextDate" dateFormat="dd/mm/yy" showIcon iconDisplay="input" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="rec-end">Hasta (opcional)</label>
                    <DatePicker inputId="rec-end" v-model="form.endDate" dateFormat="dd/mm/yy" showIcon iconDisplay="input" showButtonBar fluid />
                </div>
            </div>

            <div class="flex items-start gap-3 p-3 rounded-lg bg-emphasis">
                <ToggleSwitch v-model="form.autoCreate" inputId="rec-auto" />
                <label for="rec-auto" class="text-sm">
                    <span class="font-medium block">{{ form.autoCreate ? 'Se carga solo' : 'Me avisa y lo cargo yo' }}</span>
                    <span class="text-muted-color">{{ form.autoCreate ? 'Para montos fijos: suscripciones, cuotas, sueldo.' : 'Para montos que cambian: luz, gas, expensas. Te avisa el día que corresponde.' }}</span>
                </label>
            </div>

            <div v-if="editing" class="flex items-center gap-2">
                <Checkbox inputId="rec-active" v-model="form.active" binary />
                <label for="rec-active">Activo (desmarcalo para pausarlo)</label>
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
