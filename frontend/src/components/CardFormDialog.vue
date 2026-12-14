<script setup>
import ColorPicker from '@/components/ColorPicker.vue';
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { useCatalog } from '@/service/catalog';
import { COLORS, CURRENCIES } from '@/utils/format';
import { useConfirm } from 'primevue/useconfirm';
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

const props = defineProps({ card: { type: Object, default: null } });
const visible = defineModel('visible', { type: Boolean, default: false });

const router = useRouter();
const { user } = useAuthStore();
const { catalog, reload } = useCatalog();
const confirm = useConfirm();
const form = ref({});
const error = ref(null);
const saving = ref(false);
const editing = computed(() => Boolean(props.card));
const days = Array.from({ length: 31 }, (_, i) => i + 1);
const accountOptions = computed(() => catalog.accounts.filter((a) => !a.archived).map((a) => ({ label: `${a.name} (${a.currency})`, value: a.id })));

async function save() {
    error.value = null;
    saving.value = true;
    const f = form.value;
    const body = {
        name: f.name,
        currency: f.currency,
        creditLimit: f.creditLimit ?? 0,
        closingDay: f.closingDay,
        dueDay: f.dueDay,
        payAccountId: f.payAccountId ?? null,
        color: f.color
    };
    try {
        if (editing.value) await apiService.updateCard(props.card.id, body);
        else await apiService.createCard(body);
        await reload();
        visible.value = false;
    } catch (err) {
        error.value = err.message;
    } finally {
        saving.value = false;
    }
}

async function toggleArchive() {
    await apiService.updateCard(props.card.id, { archived: !props.card.archived });
    await reload();
    visible.value = false;
}

function remove() {
    confirm.require({
        header: 'Borrar tarjeta',
        message: `¿Borrar ${props.card.name} y todos sus consumos y pagos? No se puede deshacer.`,
        icon: 'pi pi-exclamation-triangle',
        acceptProps: { label: 'Borrar', severity: 'danger' },
        rejectProps: { label: 'Cancelar', severity: 'secondary', outlined: true },
        accept: async () => {
            await apiService.deleteCard(props.card.id);
            await reload();
            visible.value = false;
            router.push('/tarjetas');
        }
    });
}

// Al abrir (también si se monta ya abierto, como los diálogos que se cargan al usarlos).
watch(visible, (v) => {
    if (!v) return;
    error.value = null;
    const currency = user.value?.baseCurrency ?? 'ARS';
    // Se propone una cuenta en la moneda de la tarjeta (no la primera de la lista, que podía ser la de dólares).
    const active = catalog.accounts.filter((a) => !a.archived);
    const payAccount = active.find((a) => a.currency === currency && a.type === 'bank') ?? active.find((a) => a.currency === currency) ?? active[0];
    form.value = props.card
        ? { ...props.card }
        : {
              name: '',
              currency,
              creditLimit: null,
              closingDay: 25,
              dueDay: 5,
              payAccountId: payAccount?.id ?? null,
              color: COLORS[1]
          };
}, { immediate: true });
</script>

<template>
    <Dialog v-model:visible="visible" modal :header="editing ? 'Editar tarjeta' : 'Nueva tarjeta'" class="w-full max-w-md" :breakpoints="{ '575px': '100vw' }">
        <form class="flex flex-col gap-4" @submit.prevent="save">
            <div class="flex flex-col gap-2">
                <label for="card-name">Nombre</label>
                <InputText id="card-name" v-model="form.name" placeholder="Ej: Visa Galicia" required autofocus fluid />
            </div>
            <div class="grid grid-cols-3 gap-3">
                <div class="col-span-2 flex flex-col gap-2">
                    <label for="card-limit">Límite</label>
                    <InputNumber inputId="card-limit" v-model="form.creditLimit" mode="decimal" locale="es-AR" :minFractionDigits="0" :maxFractionDigits="2" :min="0" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="card-currency">Moneda</label>
                    <Select inputId="card-currency" v-model="form.currency" :options="CURRENCIES" fluid />
                </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
                <div class="flex flex-col gap-2">
                    <label for="card-closing">Día de cierre</label>
                    <Select inputId="card-closing" v-model="form.closingDay" :options="days" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="card-due">Día de vencimiento</label>
                    <Select inputId="card-due" v-model="form.dueDay" :options="days" fluid />
                </div>
            </div>
            <small class="text-muted-color -mt-2">Si un mes el banco corre las fechas, cargá las reales desde ese resumen.</small>
            <div class="flex flex-col gap-2">
                <label for="card-pay">Cuenta con la que la pagás</label>
                <Select inputId="card-pay" v-model="form.payAccountId" :options="accountOptions" optionLabel="label" optionValue="value" placeholder="—" showClear fluid />
            </div>
            <div class="flex flex-col gap-2">
                <label>Color</label>
                <ColorPicker v-model="form.color" />
            </div>
            <Message v-if="error" severity="error" size="small">{{ error }}</Message>
            <div class="flex gap-2 justify-end flex-wrap">
                <template v-if="editing">
                    <Button label="Borrar" icon="pi pi-trash" severity="danger" text @click="remove" />
                    <Button :label="card.archived ? 'Reactivar' : 'Archivar'" severity="secondary" text class="mr-auto" @click="toggleArchive" />
                </template>
                <Button label="Cancelar" severity="secondary" outlined @click="visible = false" />
                <Button type="submit" label="Guardar" icon="pi pi-check" :loading="saving" />
            </div>
        </form>
    </Dialog>
</template>
