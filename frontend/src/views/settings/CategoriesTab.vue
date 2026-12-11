<script setup>
import CatDot from '@/components/CatDot.vue';
import ColorPicker from '@/components/ColorPicker.vue';
import EmojiPicker from '@/components/EmojiPicker.vue';
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { COLORS } from '@/utils/format';
import { useConfirm } from 'primevue/useconfirm';
import { useToast } from 'primevue/usetoast';
import { computed, ref } from 'vue';

// Categorías en dos niveles: categoría y subcategorías.
const toast = useToast();
const confirm = useConfirm();
const { catalog, reload } = useCatalog();

const kind = ref('expense');
const KINDS = [
    { label: 'Gastos', value: 'expense' },
    { label: 'Ingresos', value: 'income' }
];
const tree = computed(() =>
    catalog.categories
        .filter((c) => c.kind === kind.value && !c.parentId)
        .map((t) => ({ ...t, children: catalog.categories.filter((c) => c.parentId === t.id) }))
);

// Diálogo de alta/edición. `parent` para crear una subcategoría.
const dialog = ref(null);
function openNew(parent = null) {
    dialog.value = { name: '', color: parent?.color ?? COLORS[0], emoji: null, parentId: parent?.id ?? null, parentName: parent?.name ?? null };
}
function openEdit(c) {
    dialog.value = { id: c.id, name: c.name, color: c.color, emoji: c.emoji ?? null, parentId: c.parentId, parentName: c.parentName };
}
const parentOptions = computed(() => catalog.categories.filter((c) => c.kind === kind.value && !c.parentId && c.id !== dialog.value?.id));
const hasChildren = computed(() => Boolean(dialog.value?.id && catalog.categories.some((c) => c.parentId === dialog.value.id)));

async function save() {
    const d = dialog.value;
    try {
        if (d.id) await apiService.updateCategory(d.id, { name: d.name, color: d.color, emoji: d.emoji ?? '', parentId: d.parentId ?? null });
        else await apiService.createCategory({ name: d.name, color: d.color, emoji: d.emoji ?? undefined, kind: kind.value, parentId: d.parentId ?? undefined });
        dialog.value = null;
        await reload();
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 3000 });
    }
}
async function toggle(c) {
    await apiService.updateCategory(c.id, { archived: !c.archived });
    await reload();
}
function remove(c) {
    const msg = c.parentId
        ? `¿Borrar ${c.name}? Sus movimientos pasan a ${c.parentName}.`
        : `¿Borrar ${c.name} y sus subcategorías? Los movimientos quedan sin categoría. Si solo querés ocultarla, archivala.`;
    confirm.require({
        header: 'Borrar categoría',
        message: msg,
        icon: 'pi pi-trash',
        acceptProps: { label: 'Borrar', severity: 'danger' },
        rejectProps: { label: 'Cancelar', severity: 'secondary', outlined: true },
        accept: async () => {
            await apiService.deleteCategory(c.id);
            await reload();
        }
    });
}
</script>

<template>
    <div class="flex flex-col gap-4">
        <div class="flex flex-wrap items-center gap-3">
            <SelectButton v-model="kind" :options="KINDS" optionLabel="label" optionValue="value" :allowEmpty="false" />
            <Button label="Nueva categoría" icon="pi pi-plus" class="ml-auto" @click="openNew()" />
        </div>

        <div class="flex flex-col divide-y divide-surface-200 dark:divide-surface-700 border border-surface rounded-lg">
            <div v-for="t in tree" :key="t.id" class="py-1">
                <div class="flex items-center gap-2 px-3 py-1" :class="{ 'opacity-50': t.archived }">
                    <CatDot :color="t.color" :emoji="t.emoji" size="md" />
                    <span class="font-semibold flex-1 min-w-0 truncate">{{ t.name }}</span>
                    <Button icon="pi pi-plus" text rounded size="small" severity="secondary" v-tooltip="'Agregar subcategoría'" aria-label="Agregar subcategoría" @click="openNew(t)" />
                    <Button icon="pi pi-pencil" text rounded size="small" severity="secondary" v-tooltip="'Editar'" aria-label="Editar" @click="openEdit(t)" />
                    <Button :icon="t.archived ? 'pi pi-replay' : 'pi pi-eye-slash'" text rounded size="small" severity="secondary" v-tooltip="t.archived ? 'Reactivar' : 'Archivar'" :aria-label="t.archived ? 'Reactivar' : 'Archivar'" @click="toggle(t)" />
                    <Button icon="pi pi-trash" text rounded size="small" severity="danger" v-tooltip="'Borrar'" aria-label="Borrar" @click="remove(t)" />
                </div>
                <div v-for="c in t.children" :key="c.id" class="flex items-center gap-2 pl-9 pr-3 py-0.5" :class="{ 'opacity-50': c.archived || t.archived }">
                    <CatDot v-if="c.emoji" :color="t.color" :emoji="c.emoji" />
                    <i v-else class="pi pi-angle-right text-xs text-muted-color" />
                    <span class="flex-1 min-w-0 truncate">{{ c.name }}</span>
                    <Button icon="pi pi-pencil" text rounded size="small" severity="secondary" aria-label="Editar" @click="openEdit(c)" />
                    <Button :icon="c.archived ? 'pi pi-replay' : 'pi pi-eye-slash'" text rounded size="small" severity="secondary" :aria-label="c.archived ? 'Reactivar' : 'Archivar'" @click="toggle(c)" />
                    <Button icon="pi pi-trash" text rounded size="small" severity="danger" aria-label="Borrar" @click="remove(c)" />
                </div>
            </div>
        </div>
    </div>

    <Dialog :visible="Boolean(dialog)" modal :header="dialog?.id ? 'Editar categoría' : dialog?.parentName ? `Nueva subcategoría de ${dialog.parentName}` : 'Nueva categoría'" class="w-full max-w-sm" :breakpoints="{ '575px': '100vw' }" @update:visible="(v) => !v && (dialog = null)">
        <form v-if="dialog" class="flex flex-col gap-4" @submit.prevent="save">
            <div class="flex flex-col gap-2">
                <label for="cat-name">Nombre</label>
                <InputText id="cat-name" v-model="dialog.name" required fluid autofocus />
            </div>
            <div v-if="!hasChildren" class="flex flex-col gap-2">
                <label for="cat-parent">Dentro de</label>
                <Select inputId="cat-parent" v-model="dialog.parentId" :options="parentOptions" optionLabel="name" optionValue="id" placeholder="Ninguna (es una categoría principal)" showClear fluid />
            </div>
            <div class="flex flex-col gap-2">
                <label>Emoji</label>
                <EmojiPicker v-model="dialog.emoji" />
                <small v-if="dialog.parentId" class="text-muted-color">Si no elegís ninguno usa el de su categoría.</small>
            </div>
            <div v-if="!dialog.parentId" class="flex flex-col gap-2">
                <label>Color</label>
                <ColorPicker v-model="dialog.color" />
                <small class="text-muted-color">Las subcategorías usan el color de su categoría.</small>
            </div>
            <div class="flex justify-end gap-2">
                <Button label="Cancelar" severity="secondary" outlined @click="dialog = null" />
                <Button type="submit" label="Guardar" icon="pi pi-check" />
            </div>
        </form>
    </Dialog>
</template>
