<script setup>
import CatDot from '@/components/CatDot.vue';
import NewCategoryDialog from '@/components/NewCategoryDialog.vue';
import { useCatalog } from '@/service/catalog';
import { groupedCategories } from '@/utils/format';
import { computed, ref } from 'vue';

// Selector de categoría agrupado por categoría de arriba, con buscador.
// Se puede elegir la categoría de arriba (fila en negrita) o una subcategoría.
const props = defineProps({
    // 'expense', 'income' o null para todas.
    kind: { type: String, default: 'expense' },
    inputId: { type: String, default: undefined },
    placeholder: { type: String, default: 'Sin categoría' },
    // Una categoría archivada que hay que mostrar igual (la del movimiento que se edita).
    keepId: { type: String, default: null },
    // Mostrar "Crear categoría" al final de la lista.
    creatable: { type: Boolean, default: true },
    // Para filtrar: suma la opción "Sin categoría" (valor 'none').
    withNone: { type: Boolean, default: false }
});
const model = defineModel({ type: String, default: null });
const { catalog } = useCatalog();

const groups = computed(() => {
    const cats = catalog.categories.map((c) => (c.id === props.keepId ? { ...c, archived: false } : c));
    const groups = groupedCategories(cats, props.kind);
    if (!props.withNone) return groups;
    const none = { id: 'none', name: 'Sin categoría', label: 'Sin categoría', fullLabel: 'Sin categoría', color: '#94a3b8', top: true };
    return [{ label: 'Sin categoría', items: [none] }, ...groups];
});
const selected = computed(() => groups.value.flatMap((g) => g.items).find((i) => i.id === model.value));

// Crear una nueva desde la lista (con lo que se escribió en el buscador).
const select = ref();
const filterText = ref('');
const creating = ref(false);
// Si ya hay una con ese nombre exacto no ofrecemos crear otra igual.
const exists = computed(() => {
    const t = filterText.value.trim().toLowerCase();
    return !!t && groups.value.some((g) => g.items.some((i) => i.name.toLowerCase() === t));
});
function openCreate() {
    select.value?.hide?.();
    creating.value = true;
}
</script>

<template>
    <Select
        ref="select"
        v-model="model"
        :inputId="inputId"
        :options="groups"
        optionLabel="label"
        optionValue="id"
        optionGroupLabel="label"
        optionGroupChildren="items"
        :placeholder="placeholder"
        filter
        filterPlaceholder="Buscar categoría"
        :filterFields="['label', 'fullLabel']"
        showClear
        fluid
        :pt="{ optionGroup: { class: 'hidden!' } }"
        @filter="(e) => (filterText = e.value)"
        @show="filterText = ''"
    >
        <template v-if="creatable && kind && !exists" #footer>
            <button type="button" class="create-row" @click="openCreate">
                <i class="pi pi-plus" />{{ filterText.trim() ? `Crear "${filterText.trim()}"` : 'Crear categoría o subcategoría' }}
            </button>
        </template>
        <template #emptyfilter>
            <span class="text-muted-color text-sm">No hay ninguna con ese nombre</span>
        </template>
        <template #value="{ placeholder: ph }">
            <span v-if="selected" class="flex items-center gap-2">
                <CatDot :color="selected.color" :emoji="selected.emoji" />{{ selected.fullLabel }}
            </span>
            <span v-else>{{ ph }}</span>
        </template>
        <template #option="{ option }">
            <span v-if="option.top" class="flex items-center gap-2 font-semibold">
                <CatDot :color="option.color" :emoji="option.emoji" />{{ option.name }}
            </span>
            <span v-else class="flex items-center gap-2 pl-5">
                <CatDot :color="option.color" :emoji="option.emoji" />{{ option.name }}
            </span>
        </template>
    </Select>
    <NewCategoryDialog v-if="creatable && kind" v-model:visible="creating" :kind="kind" :name="filterText" @created="(id) => (model = id)" />
</template>

<style scoped>
.create-row {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.75rem 1rem;
    border: 0;
    border-top: 1px solid var(--p-content-border-color);
    background: transparent;
    color: var(--p-primary-color);
    font: inherit;
    font-weight: 600;
    text-align: left;
    cursor: pointer;
}
.create-row:hover {
    background: var(--p-content-hover-background);
}
</style>
