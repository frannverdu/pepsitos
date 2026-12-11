<script setup>
import ColorPicker from '@/components/ColorPicker.vue';
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { useCatalog } from '@/service/catalog';
import { ACCOUNT_TYPES, COLORS, CURRENCIES } from '@/utils/format';
import { useConfirm } from 'primevue/useconfirm';
import { computed, ref, watch } from 'vue';

const props = defineProps({ account: { type: Object, default: null } });
const visible = defineModel('visible', { type: Boolean, default: false });

const { user } = useAuthStore();
const { reload } = useCatalog();
const confirm = useConfirm();
const form = ref({});
const error = ref(null);
const saving = ref(false);
const editing = computed(() => Boolean(props.account));

async function save() {
    error.value = null;
    saving.value = true;
    const { name, type, currency, initialBalance, color } = form.value;
    const body = { name, type, currency, initialBalance: initialBalance ?? 0, color };
    try {
        if (editing.value) await apiService.updateAccount(props.account.id, body);
        else await apiService.createAccount(body);
        await reload();
        visible.value = false;
    } catch (err) {
        error.value = err.message;
    } finally {
        saving.value = false;
    }
}

async function toggleArchive() {
    await apiService.updateAccount(props.account.id, { archived: !props.account.archived });
    await reload();
    visible.value = false;
}

function remove() {
    confirm.require({
        header: 'Borrar cuenta',
        message: `¿Borrar ${props.account.name} y todos sus movimientos? No se puede deshacer.`,
        icon: 'pi pi-exclamation-triangle',
        acceptProps: { label: 'Borrar', severity: 'danger' },
        rejectProps: { label: 'Cancelar', severity: 'secondary', outlined: true },
        accept: async () => {
            await apiService.deleteAccount(props.account.id);
            await reload();
            visible.value = false;
        }
    });
}

// Al abrir (también si se monta ya abierto, como los diálogos que se cargan al usarlos).
watch(visible, (v) => {
    if (!v) return;
    error.value = null;
    form.value = props.account
        ? { ...props.account }
        : { name: '', type: 'bank', currency: user.value?.baseCurrency ?? 'ARS', initialBalance: 0, color: COLORS[0] };
}, { immediate: true });
</script>

<template>
    <Dialog v-model:visible="visible" modal :header="editing ? 'Editar cuenta' : 'Nueva cuenta'" class="w-full max-w-md" :breakpoints="{ '575px': '100vw' }">
        <form class="flex flex-col gap-4" @submit.prevent="save">
            <div class="flex flex-col gap-2">
                <label for="acc-name">Nombre</label>
                <InputText id="acc-name" v-model="form.name" placeholder="Ej: Caja de ahorro" required autofocus fluid />
            </div>
            <div class="grid grid-cols-2 gap-3">
                <div class="flex flex-col gap-2">
                    <label for="acc-type">Tipo</label>
                    <Select inputId="acc-type" v-model="form.type" :options="ACCOUNT_TYPES" optionLabel="label" optionValue="value" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="acc-currency">Moneda</label>
                    <Select inputId="acc-currency" v-model="form.currency" :options="CURRENCIES" editable fluid />
                </div>
            </div>
            <div class="flex flex-col gap-2">
                <label for="acc-balance">Saldo inicial</label>
                <InputNumber inputId="acc-balance" v-model="form.initialBalance" mode="decimal" locale="es-AR" :minFractionDigits="0" :maxFractionDigits="2" fluid />
                <small class="text-muted-color">El saldo que tenía la cuenta antes del primer movimiento que cargues.</small>
            </div>
            <div class="flex flex-col gap-2">
                <label>Color</label>
                <ColorPicker v-model="form.color" />
            </div>
            <Message v-if="error" severity="error" size="small">{{ error }}</Message>
            <div class="flex gap-2 justify-end flex-wrap">
                <template v-if="editing">
                    <Button label="Borrar" icon="pi pi-trash" severity="danger" text @click="remove" />
                    <Button :label="account.archived ? 'Reactivar' : 'Archivar'" severity="secondary" text class="mr-auto" @click="toggleArchive" />
                </template>
                <Button label="Cancelar" severity="secondary" outlined @click="visible = false" />
                <Button type="submit" label="Guardar" icon="pi pi-check" :loading="saving" />
            </div>
        </form>
    </Dialog>
</template>
