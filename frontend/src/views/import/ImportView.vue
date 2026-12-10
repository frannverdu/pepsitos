<script setup>
import CategorySelect from '@/components/CategorySelect.vue';
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { addMonths, categoryLabel, money, monthName, shortDate } from '@/utils/format';
import { fileToBase64, pdfText } from '@/utils/pdfText';
import { useToast } from 'primevue/usetoast';
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

// Importar el resumen de una tarjeta: pegar el texto o subir el PDF (o una foto,
// si el servidor tiene IA). Se revisa todo en una vista previa antes de cargar.
const route = useRoute();
const router = useRouter();
const toast = useToast();
const { catalog, reload } = useCatalog();

const cards = computed(() => catalog.cards.filter((c) => !c.archived));
const cardId = ref(route.query.tarjeta ?? cards.value[0]?.id ?? null);
const card = computed(() => catalog.cards.find((c) => c.id === cardId.value));
const statementMonth = ref(null);
watch(
    card,
    (c) => {
        if (c && !statementMonth.value) statementMonth.value = route.query.mes ?? c.lastStatement.month;
    },
    { immediate: true }
);
const monthOptions = computed(() => {
    if (!card.value) return [];
    const now = card.value.currentStatement.month;
    return [-6, -5, -4, -3, -2, -1, 0, 1].map((i) => addMonths(now, i)).reverse().map((m) => ({ label: monthName(m), value: m }));
});

const aiEnabled = ref(false);
onMounted(async () => {
    aiEnabled.value = (await apiService.getImportStatus().catch(() => ({}))).aiEnabled ?? false;
});

const mode = ref('text');
const text = ref('');
const file = ref(null);
const reading = ref(false);
const items = ref(null);
const error = ref(null);

function onFile(e) {
    file.value = e.target.files?.[0] ?? null;
    error.value = null;
}
const isPdf = computed(() => file.value?.type === 'application/pdf');

async function read(useAi = false) {
    error.value = null;
    if (!card.value || !statementMonth.value) return (error.value = 'Elegí la tarjeta y el resumen');
    reading.value = true;
    try {
        const body = { cardId: card.value.id, statementMonth: statementMonth.value };
        if (mode.value === 'text') {
            if (!text.value.trim()) throw new Error('Pegá el texto del resumen');
            body.text = text.value;
        } else {
            if (!file.value) throw new Error('Elegí un archivo');
            if (file.value.size > 15 * 1024 * 1024) throw new Error('El archivo es muy grande (máximo 15 MB)');
            if (isPdf.value && !useAi) {
                body.text = await pdfText(file.value);
                if (!body.text.trim()) throw new Error(aiEnabled.value ? 'El PDF no tiene texto (¿es escaneado?). Probá leerlo con IA.' : 'El PDF no tiene texto (¿es escaneado?). Copiá el texto desde el home banking y pegalo.');
            } else {
                body.file = await fileToBase64(file.value);
                body.mediaType = file.value.type;
            }
        }
        const r = await apiService.importPreview(body);
        items.value = r.items.map((i) => ({ ...i, selected: !i.duplicateOf }));
    } catch (err) {
        error.value = err.message;
    } finally {
        reading.value = false;
    }
}

const selected = computed(() => (items.value ?? []).filter((i) => i.selected));
const totals = computed(() => {
    const out = {};
    for (const i of selected.value) out[i.currency] = (out[i.currency] ?? 0) + (i.kind === 'income' ? -i.amount : i.amount);
    return out;
});
const uncategorized = computed(() => selected.value.filter((i) => !i.categoryId && i.kind === 'expense').length);

const saving = ref(false);
async function commit() {
    saving.value = true;
    try {
        const r = await apiService.importCommit({
            cardId: card.value.id,
            statementMonth: statementMonth.value,
            items: selected.value.map(({ date, description, amount, currency, kind, categoryId, installmentNumber, installmentTotal }) => ({
                date, description, amount, currency, kind, categoryId, installmentNumber, installmentTotal
            }))
        });
        await reload();
        toast.add({ severity: 'success', summary: `Se cargaron ${r.created} movimientos`, detail: 'Las cuotas que faltan quedaron en los resúmenes siguientes.', life: 4000 });
        router.push(`/tarjetas/${card.value.id}/${statementMonth.value}`);
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 4000 });
    } finally {
        saving.value = false;
    }
}
function toggleAll(v) {
    for (const i of items.value) i.selected = v;
}
</script>

<template>
    <div class="flex flex-col gap-4">
        <Card v-if="!cards.length">
            <template #content>
                <p class="m-0 text-muted-color">Primero cargá una tarjeta. <router-link to="/tarjetas?nueva=1">Agregar tarjeta</router-link></p>
            </template>
        </Card>

        <template v-else-if="!items">
            <Card>
                <template #content>
                    <div class="flex flex-col gap-4">
                        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div class="flex flex-col gap-2">
                                <label for="imp-card">Tarjeta</label>
                                <Select inputId="imp-card" v-model="cardId" :options="cards" optionLabel="name" optionValue="id" fluid />
                            </div>
                            <div class="flex flex-col gap-2">
                                <label for="imp-month">Resumen (mes de cierre)</label>
                                <Select inputId="imp-month" v-model="statementMonth" :options="monthOptions" optionLabel="label" optionValue="value" fluid>
                                    <template #option="{ option }"><span class="capitalize">{{ option.label }}</span></template>
                                    <template #value="{ value }"><span class="capitalize">{{ value ? monthName(value) : '' }}</span></template>
                                </Select>
                            </div>
                        </div>

                        <SelectButton
                            v-model="mode"
                            :options="[
                                { label: 'Pegar texto', value: 'text', icon: 'pi pi-clipboard' },
                                { label: 'Subir PDF o foto', value: 'file', icon: 'pi pi-upload' }
                            ]"
                            optionLabel="label"
                            optionValue="value"
                            :allowEmpty="false"
                            fluid
                        >
                            <template #option="{ option }"><i :class="option.icon" class="mr-2" />{{ option.label }}</template>
                        </SelectButton>

                        <div v-if="mode === 'text'" class="flex flex-col gap-2">
                            <Textarea v-model="text" rows="10" placeholder="Copiá los consumos del resumen (desde el PDF o el home banking) y pegalos acá. Cada renglón con fecha, descripción y monto." class="font-mono text-sm" fluid />
                            <small class="text-muted-color">Se reconocen cuotas (C.03/06), consumos en dólares y devoluciones. Los pagos y saldos se ignoran.</small>
                        </div>

                        <div v-else class="flex flex-col gap-3">
                            <label class="flex flex-col items-center justify-center gap-2 p-6 border-2 border-dashed border-surface rounded-lg cursor-pointer hover:bg-emphasis text-center">
                                <i class="pi pi-file-pdf text-3xl text-muted-color" />
                                <span v-if="file" class="font-medium">{{ file.name }}</span>
                                <span v-else class="text-muted-color">Tocá para elegir el PDF del resumen{{ aiEnabled ? ' o una foto' : '' }}</span>
                                <input type="file" :accept="aiEnabled ? 'application/pdf,image/*' : 'application/pdf'" capture="environment" class="hidden" @change="onFile" />
                            </label>
                            <Message v-if="!aiEnabled" severity="secondary" size="small" :closable="false">
                                Se lee el texto del PDF en tu dispositivo. Para fotos o PDF escaneados hay que configurar la IA en el servidor (ANTHROPIC_API_KEY).
                            </Message>
                        </div>

                        <Message v-if="error" severity="error" size="small">{{ error }}</Message>

                        <div class="flex flex-wrap gap-2 justify-end">
                            <Button v-if="mode === 'file' && isPdf && aiEnabled" label="Leer con IA" icon="pi pi-sparkles" severity="secondary" outlined :loading="reading" @click="read(true)" />
                            <Button :label="mode === 'file' && file && !isPdf ? 'Leer foto con IA' : 'Leer resumen'" icon="pi pi-search" :loading="reading" @click="read(mode === 'file' && file && !isPdf)" />
                        </div>
                    </div>
                </template>
            </Card>
        </template>

        <template v-else>
            <div class="flex flex-wrap items-center gap-2">
                <Button icon="pi pi-arrow-left" label="Volver" text severity="secondary" @click="items = null" />
                <span class="text-sm text-muted-color">
                    {{ card.name }} · <span class="capitalize">{{ monthName(statementMonth) }}</span> · {{ selected.length }} de {{ items.length }} seleccionados
                </span>
                <span class="flex-1" />
                <Tag v-for="(v, cur) in totals" :key="cur" severity="secondary" class="amount text-base!">{{ money(v, cur) }}</Tag>
            </div>
            <Message v-if="items.some((i) => i.duplicateOf)" severity="warn" size="small" :closable="false">
                Algunas líneas parecen ya cargadas en este resumen (mismo monto): quedaron sin marcar.
            </Message>

            <Card :pt="{ body: { class: 'p-0!' } }" class="overflow-hidden">
                <template #content>
                    <div class="flex items-center gap-2 px-4 py-2 border-b border-surface text-sm">
                        <Checkbox :modelValue="selected.length === items.length" binary inputId="imp-all" @update:modelValue="toggleAll" />
                        <label for="imp-all">Todos</label>
                        <span v-if="uncategorized" class="ml-auto text-muted-color">{{ uncategorized }} sin categoría</span>
                    </div>
                    <div v-for="it in items" :key="it.line" class="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-3 border-b border-surface last:border-b-0" :class="{ 'opacity-50': !it.selected }">
                        <div class="flex items-start gap-3 flex-1 min-w-0">
                            <Checkbox v-model="it.selected" binary :inputId="`imp-${it.line}`" class="mt-1" />
                            <div class="flex-1 min-w-0 flex flex-col gap-1">
                                <InputText v-model="it.description" size="small" fluid />
                                <div class="flex flex-wrap items-center gap-2 text-xs text-muted-color">
                                    <span>{{ shortDate(it.date) }}</span>
                                    <Tag v-if="it.installmentTotal" :value="`Cuota ${it.installmentNumber}/${it.installmentTotal}`" severity="info" class="text-xs!" />
                                    <Tag v-if="it.kind === 'income'" value="Devolución" severity="success" class="text-xs!" />
                                    <Tag v-if="it.duplicateOf" :value="`¿Ya cargado? ${it.duplicateOf.description}`" severity="warn" class="text-xs! max-w-full truncate" />
                                    <span v-if="it.categorySource === 'history'" title="Por lo que cargaste antes"><i class="pi pi-history text-xs" /> sugerida</span>
                                </div>
                            </div>
                            <span class="amount font-semibold sm:hidden shrink-0" :class="{ 'text-green-600 dark:text-green-400': it.kind === 'income' }">{{ it.kind === 'income' ? '−' : '' }}{{ money(it.amount, it.currency) }}</span>
                        </div>
                        <div class="sm:w-64 pl-8 sm:pl-0">
                            <CategorySelect v-if="it.kind === 'expense'" v-model="it.categoryId" kind="expense" :inputId="`imp-cat-${it.line}`" />
                            <span v-else class="text-sm text-muted-color">{{ categoryLabel(it.categoryName, it.categoryParentName) }}</span>
                        </div>
                        <span class="amount font-semibold hidden sm:block w-32 text-right" :class="{ 'text-green-600 dark:text-green-400': it.kind === 'income' }">{{ it.kind === 'income' ? '−' : '' }}{{ money(it.amount, it.currency) }}</span>
                    </div>
                </template>
            </Card>

            <div class="flex justify-end gap-2 sticky bottom-20 lg:bottom-4">
                <Button :label="`Cargar ${selected.length} movimientos`" icon="pi pi-check" size="large" class="shadow-lg" :disabled="!selected.length" :loading="saving" @click="commit" />
            </div>
        </template>
    </div>
</template>
