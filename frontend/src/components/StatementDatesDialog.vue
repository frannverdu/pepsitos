<script setup>
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { fromDateStr, toDateStr } from '@/utils/format';
import { ref, watch } from 'vue';

const props = defineProps({ statement: { type: Object, required: true } });
const visible = defineModel('visible', { type: Boolean, default: false });
const emit = defineEmits(['saved']);

const { reload } = useCatalog();
const closing = ref(null);
const due = ref(null);
const error = ref(null);

async function save(body) {
    error.value = null;
    try {
        await apiService.setStatementDates(props.statement.card.id, props.statement.month, body);
        await reload();
        visible.value = false;
        emit('saved');
    } catch (err) {
        error.value = err.message;
    }
}

// Al abrir (también si se monta ya abierto, como los diálogos que se cargan al usarlos).
watch(visible, (v) => {
    if (!v) return;
    error.value = null;
    closing.value = fromDateStr(props.statement.closingDate);
    due.value = fromDateStr(props.statement.dueDate);
}, { immediate: true });
</script>

<template>
    <Dialog v-model:visible="visible" modal header="Fechas reales del resumen" class="w-full max-w-md" :breakpoints="{ '575px': '100vw' }">
        <form class="flex flex-col gap-4" @submit.prevent="save({ closingDate: toDateStr(closing), dueDate: toDateStr(due) })">
            <small class="text-muted-color">Las compras se reacomodan entre resúmenes según la nueva fecha de cierre.</small>
            <div class="grid grid-cols-2 gap-3">
                <div class="flex flex-col gap-2">
                    <label for="st-closing">Cierre</label>
                    <DatePicker inputId="st-closing" v-model="closing" dateFormat="dd/mm/yy" showIcon iconDisplay="input" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="st-due">Vencimiento</label>
                    <DatePicker inputId="st-due" v-model="due" dateFormat="dd/mm/yy" showIcon iconDisplay="input" fluid />
                </div>
            </div>
            <Message v-if="error" severity="error" size="small">{{ error }}</Message>
            <div class="flex gap-2 justify-end flex-wrap">
                <Button v-if="statement.overridden" label="Volver a las habituales" severity="secondary" text class="mr-auto" @click="save({})" />
                <Button label="Cancelar" severity="secondary" outlined @click="visible = false" />
                <Button type="submit" label="Guardar" icon="pi pi-check" />
            </div>
        </form>
    </Dialog>
</template>
