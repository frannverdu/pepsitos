<script setup>
import { useCatalog } from '@/service/catalog';
import { groupedCategories } from '@/utils/format';
import { computed } from 'vue';

// Selector de categoría agrupado por categoría de arriba, con buscador.
// Se puede elegir la categoría de arriba (fila en negrita) o una subcategoría.
const props = defineProps({
    // 'expense', 'income' o null para todas.
    kind: { type: String, default: 'expense' },
    inputId: { type: String, default: undefined },
    placeholder: { type: String, default: 'Sin categoría' },
    // Una categoría archivada que hay que mostrar igual (la del movimiento que se edita).
    keepId: { type: String, default: null }
});
const model = defineModel({ type: String, default: null });
const { catalog } = useCatalog();

const groups = computed(() => {
    const cats = catalog.categories.map((c) => (c.id === props.keepId ? { ...c, archived: false } : c));
    return groupedCategories(cats, props.kind);
});
const selected = computed(() => groups.value.flatMap((g) => g.items).find((i) => i.id === model.value));
</script>

<template>
    <Select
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
    >
        <template #value="{ placeholder: ph }">
            <span v-if="selected" class="flex items-center gap-2">
                <span class="inline-block w-3 h-3 rounded-full shrink-0" :style="{ background: selected.color }" />{{ selected.fullLabel }}
            </span>
            <span v-else>{{ ph }}</span>
        </template>
        <template #option="{ option }">
            <span v-if="option.top" class="flex items-center gap-2 font-semibold">
                <span class="inline-block w-3 h-3 rounded-full" :style="{ background: option.color }" />{{ option.name }}
            </span>
            <span v-else class="flex items-center gap-2 pl-5">
                <span class="inline-block w-2 h-2 rounded-full" :style="{ background: option.color }" />{{ option.name }}
            </span>
        </template>
    </Select>
</template>
