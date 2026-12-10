<script setup>
import { apiService } from '@/service/api';
import { categoryLabel, money } from '@/utils/format';
import { ref } from 'vue';

// Descripción con autocompletado: mientras se escribe muestra movimientos
// anteriores parecidos con su categoría. Al elegir uno se emite `pick` con la
// sugerencia (categoría, cuenta o tarjeta, monto) para completar el formulario.
const props = defineProps({
    kind: { type: String, default: 'expense' },
    inputId: { type: String, default: undefined },
    placeholder: { type: String, default: 'Ej: Supermercado' }
});
const model = defineModel({ type: String, default: '' });
const emit = defineEmits(['pick']);

const suggestions = ref([]);
let seq = 0;

async function search(q) {
    const mine = ++seq;
    try {
        const kind = props.kind === 'income' ? 'income' : 'expense';
        const r = await apiService.getSuggestions(q, kind);
        if (mine === seq) suggestions.value = r;
    } catch {
        suggestions.value = [];
    }
}

function update(v) {
    model.value = typeof v === 'string' ? v : (v?.description ?? '');
}
</script>

<template>
    <AutoComplete
        :modelValue="model"
        :inputId="inputId"
        :suggestions="suggestions"
        optionLabel="description"
        :placeholder="placeholder"
        :delay="150"
        :minLength="1"
        fluid
        @update:modelValue="update"
        @complete="search($event.query)"
        @option-select="emit('pick', $event.value)"
    >
        <template #option="{ option }">
            <div class="flex items-center gap-3 w-full min-w-0">
                <div class="flex-1 min-w-0">
                    <div class="truncate">{{ option.description }}</div>
                    <div class="text-xs text-muted-color truncate">
                        {{ categoryLabel(option.categoryName, option.categoryParentName) }}
                        <span v-if="option.count > 1"> · {{ option.count }} veces</span>
                    </div>
                </div>
                <span class="text-sm text-muted-color shrink-0">{{ money(option.lastAmount, option.currency) }}</span>
            </div>
        </template>
    </AutoComplete>
</template>
