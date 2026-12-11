<script setup>
import CatDot from '@/components/CatDot.vue';
import EmojiPicker from '@/components/EmojiPicker.vue';
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { COLORS } from '@/utils/format';
import { computed, nextTick, ref, watch } from 'vue';

// Crear una categoría o subcategoría sin salir del gasto o ingreso que se está cargando.
const props = defineProps({
    kind: { type: String, default: 'expense' },
    // Lo que se escribió en el buscador, para no tener que repetirlo.
    name: { type: String, default: '' }
});
const visible = defineModel('visible', { type: Boolean, default: false });
const emit = defineEmits(['created']);
const { catalog, reload } = useCatalog();

const form = ref({ name: '', parentId: null, emoji: null, color: COLORS[0] });
const showEmojis = ref(false);
const saving = ref(false);
const error = ref(null);
const nameInput = ref();

const parents = computed(() => [
    { id: null, name: 'Ninguna: es una categoría nueva' },
    ...catalog.categories.filter((c) => !c.parentId && !c.archived && c.kind === props.kind)
]);
const parent = computed(() => catalog.categories.find((c) => c.id === form.value.parentId) ?? null);

async function save() {
    const f = form.value;
    if (!f.name.trim()) return (error.value = 'Poné un nombre');
    saving.value = true;
    error.value = null;
    try {
        const body = { name: f.name.trim(), kind: props.kind, emoji: f.emoji || null };
        if (f.parentId) body.parentId = f.parentId;
        else body.color = f.color;
        const c = await apiService.createCategory(body);
        await reload();
        emit('created', c.id);
        visible.value = false;
    } catch (err) {
        error.value = err.message;
    } finally {
        saving.value = false;
    }
}

// Al abrir (también si se monta ya abierto, como los diálogos que se cargan al usarlos).
watch(visible, (v) => {
    if (!v) return;
    const n = props.name.trim();
    form.value = { name: n ? n[0].toUpperCase() + n.slice(1) : '', parentId: null, emoji: null, color: COLORS[catalog.categories.length % COLORS.length] };
    showEmojis.value = false;
    error.value = null;
    nextTick(() => nameInput.value?.$el?.focus?.());
}, { immediate: true });
</script>

<template>
    <Dialog v-model:visible="visible" modal :header="form.parentId ? 'Nueva subcategoría' : 'Nueva categoría'" class="w-full max-w-md" :breakpoints="{ '575px': '100vw' }">
        <form class="flex flex-col gap-4" @submit.prevent="save">
            <div class="flex flex-col gap-2">
                <label for="nc-name">Nombre</label>
                <div class="flex items-center gap-2">
                    <button type="button" class="emoji-toggle" :aria-label="form.emoji ? `Emoji ${form.emoji}` : 'Elegir emoji'" @click="showEmojis = !showEmojis">
                        <CatDot v-if="form.emoji || !form.parentId" :emoji="form.emoji" :color="form.parentId ? parent?.color : form.color" size="md" />
                        <i v-else class="pi pi-face-smile text-muted-color" />
                    </button>
                    <InputText id="nc-name" ref="nameInput" v-model="form.name" :placeholder="kind === 'income' ? 'Ej: Freelance' : 'Ej: Seguro del auto'" maxlength="60" fluid />
                </div>
            </div>
            <Transition name="fade">
                <EmojiPicker v-if="showEmojis" v-model="form.emoji" />
            </Transition>
            <div class="flex flex-col gap-2">
                <label for="nc-parent">¿Va dentro de otra?</label>
                <Select inputId="nc-parent" v-model="form.parentId" :options="parents" optionLabel="name" optionValue="id" fluid>
                    <template #option="{ option }">
                        <span class="flex items-center gap-2"><CatDot v-if="option.id" :color="option.color" :emoji="option.emoji" />{{ option.name }}</span>
                    </template>
                </Select>
                <small class="text-muted-color">{{ form.parentId ? `Va a ser una subcategoría de ${parent?.name}.` : 'Si la elegís, queda como subcategoría (por ejemplo, Seguro del auto dentro de Transporte).' }}</small>
            </div>
            <div v-if="!form.parentId" class="flex flex-col gap-2">
                <span>Color</span>
                <div class="flex gap-2 flex-wrap">
                    <button v-for="c in COLORS" :key="c" type="button" class="color-dot" :class="{ on: form.color === c }" :style="{ background: c }" :aria-label="`Color ${c}`" @click="form.color = c" />
                </div>
            </div>
            <Message v-if="error" severity="error" size="small">{{ error }}</Message>
            <div class="flex justify-end gap-2">
                <Button label="Cancelar" severity="secondary" outlined @click="visible = false" />
                <Button type="submit" label="Crear" icon="pi pi-check" :loading="saving" />
            </div>
        </form>
    </Dialog>
</template>

<style scoped>
.emoji-toggle {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 2.6rem;
    height: 2.6rem;
    flex-shrink: 0;
    border: 1px solid var(--p-content-border-color);
    border-radius: 0.8rem;
    background: transparent;
    cursor: pointer;
}
.color-dot {
    width: 1.8rem;
    height: 1.8rem;
    border-radius: 999px;
    border: 3px solid transparent;
    cursor: pointer;
    transition: transform 0.15s ease;
}
.color-dot.on {
    border-color: var(--p-content-background);
    box-shadow: 0 0 0 2px var(--p-primary-color);
    transform: scale(1.08);
}
</style>
