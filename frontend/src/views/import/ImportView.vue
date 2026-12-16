<script setup>
import CategorySelect from '@/components/CategorySelect.vue';
import { apiService } from '@/service/api';
import { useCatalog } from '@/service/catalog';
import { addMonths, categoryLabel, CURRENCIES, money, monthName, shortDate } from '@/utils/format';
import { pdfText } from '@/utils/pdfText';
import { useToast } from 'primevue/usetoast';
import { computed, nextTick, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

// Importar el resumen de una tarjeta: pegar el texto o subir el PDF (se lee en el
// dispositivo). La tarjeta y el resumen se deducen del texto y se pueden cambiar
// en la vista previa, donde se revisa todo antes de cargar.
const route = useRoute();
const router = useRouter();
const toast = useToast();
const { catalog, reload } = useCatalog();

const cards = computed(() => catalog.cards.filter((c) => !c.archived));

// --- Paso 1: de dónde sale el texto -------------------------------------------
const mode = ref('file');
const text = ref('');
const file = ref(null);
const dragging = ref(false);
const reading = ref(false);
const error = ref(null);

function pick(f) {
    error.value = null;
    if (!f) return;
    if (f.type !== 'application/pdf') return (error.value = 'Tiene que ser el PDF del resumen');
    if (f.size > 15 * 1024 * 1024) return (error.value = 'El archivo es muy grande (máximo 15 MB)');
    file.value = f;
}
function onDrop(e) {
    dragging.value = false;
    pick(e.dataTransfer?.files?.[0]);
}

// El texto leído, para volver a armar la vista previa si se cambia la tarjeta o el resumen.
const source = ref('');

async function read() {
    error.value = null;
    reading.value = true;
    try {
        let t;
        if (mode.value === 'text') {
            t = text.value.trim();
            if (!t) throw new Error('Pegá el texto del resumen');
        } else {
            if (!file.value) throw new Error('Elegí el PDF del resumen');
            t = await pdfText(file.value);
            if (!t.trim()) throw new Error('El PDF no tiene texto (¿es una foto o está escaneado?). Copiá los consumos desde el home banking y pegalos.');
        }
        source.value = t;
        await loadPreview({ cardId: route.query.tarjeta ?? null, statementMonth: route.query.mes ?? null });
    } catch (err) {
        error.value = err.message;
    } finally {
        reading.value = false;
    }
}

// --- Paso 2: vista previa -----------------------------------------------------
const result = ref(null);
const items = ref(null);
const refreshing = ref(false);

async function loadPreview(target) {
    const r = await apiService.importPreview({ text: source.value, ...target });
    // Al cambiar de tarjeta o resumen se mantiene lo que la persona ya editó.
    const before = new Map((items.value ?? []).map((i) => [i.line, i]));
    items.value = r.items.map((i) => {
        const old = before.get(i.line);
        if (!old) return { ...i, selected: !i.duplicateOf, touched: false };
        return {
            ...i,
            description: old.description,
            categoryId: old.categoryId,
            currency: old.currency,
            categorySource: old.categoryId === i.categoryId ? i.categorySource : old.categorySource,
            touched: old.touched,
            selected: old.touched ? old.selected : !i.duplicateOf
        };
    });
    result.value = r;
    // Que la tarjeta y el resumen elegidos se vean aunque la fila se deslice.
    await nextTick();
    for (const el of document.querySelectorAll('.chip-row .on')) el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
}

const card = computed(() => catalog.cards.find((c) => c.id === result.value?.cardId));
// Monedas para cada renglón (el lector a veces se equivoca con los dólares): la de la
// tarjeta, las que trae el resumen y las de siempre.
const currencyOptions = computed(() => [...new Set([card.value?.currency, ...(items.value ?? []).map((i) => i.currency), ...CURRENCIES].filter(Boolean))]);
async function retarget(patch) {
    if (refreshing.value) return;
    refreshing.value = true;
    try {
        await loadPreview({ cardId: result.value.cardId, statementMonth: result.value.statementMonth, ...patch });
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 4000 });
    } finally {
        refreshing.value = false;
    }
}
const chooseCard = (id) => id !== result.value.cardId && retarget({ cardId: id, statementMonth: result.value.statementMonth });
const chooseMonth = (m) => m !== result.value.statementMonth && retarget({ statementMonth: m });

// Resúmenes para elegir: los últimos de la tarjeta, el abierto y el que viene.
const months = computed(() => {
    if (!card.value) return [];
    const open = card.value.currentStatement.month;
    const list = [-4, -3, -2, -1, 0, 1].map((i) => addMonths(open, i));
    const chosen = result.value.statementMonth;
    if (!list.includes(chosen)) list.push(chosen);
    return list.sort().map((m) => ({ value: m, label: monthName(m), note: m === open ? 'abierto' : m > open ? 'próximo' : null }));
});

function back() {
    items.value = null;
    result.value = null;
}

// Filtros y totales.
const filter = ref('all');
const uncatLines = ref(new Set());
watch(filter, (f) => {
    if (f === 'uncat') uncatLines.value = new Set(items.value.filter((i) => i.kind === 'expense' && !i.categoryId).map((i) => i.line));
});
const counts = computed(() => {
    const list = items.value ?? [];
    return {
        all: list.length,
        uncat: list.filter((i) => i.kind === 'expense' && !i.categoryId).length,
        dup: list.filter((i) => i.duplicateOf).length,
        inst: list.filter((i) => i.installmentTotal).length,
        refund: list.filter((i) => i.kind === 'income').length
    };
});
const FILTERS = computed(() =>
    [
        { value: 'all', label: 'Todos' },
        { value: 'uncat', label: 'Sin categoría' },
        { value: 'dup', label: '¿Ya cargados?' },
        { value: 'inst', label: 'En cuotas' },
        { value: 'refund', label: 'Devoluciones' }
    ].filter((f) => f.value === 'all' || counts.value[f.value] > 0 || filter.value === f.value)
);
const shown = computed(() => {
    const list = items.value ?? [];
    switch (filter.value) {
        case 'uncat':
            // Los que no tenían categoría al abrir el filtro: no desaparecen mientras se les pone una.
            return list.filter((i) => uncatLines.value.has(i.line));
        case 'dup':
            return list.filter((i) => i.duplicateOf);
        case 'inst':
            return list.filter((i) => i.installmentTotal);
        case 'refund':
            return list.filter((i) => i.kind === 'income');
        default:
            return list;
    }
});
const selected = computed(() => (items.value ?? []).filter((i) => i.selected));
const totals = computed(() => {
    const out = {};
    for (const i of selected.value) out[i.currency] = (out[i.currency] ?? 0) + (i.kind === 'income' ? -i.amount : i.amount);
    return out;
});
const allShownSelected = computed(() => shown.value.length > 0 && shown.value.every((i) => i.selected));
function toggleShown(v) {
    for (const i of shown.value) {
        i.selected = v;
        i.touched = true;
    }
}
function toggle(i, v) {
    i.selected = v;
    i.touched = true;
}

// Poner una categoría a todos los que no tienen.
const bulkCategory = ref(null);
function applyBulk(id) {
    if (!id) return;
    for (const i of shown.value) {
        if (i.kind === 'expense' && !i.categoryId) {
            i.categoryId = id;
            i.categorySource = null;
        }
    }
    bulkCategory.value = null;
}

const saving = ref(false);
async function commit() {
    saving.value = true;
    try {
        const r = await apiService.importCommit({
            cardId: result.value.cardId,
            statementMonth: result.value.statementMonth,
            items: selected.value.map(({ date, description, amount, currency, kind, categoryId, installmentNumber, installmentTotal }) => ({
                date,
                description,
                amount,
                currency,
                kind,
                categoryId,
                installmentNumber,
                installmentTotal
            }))
        });
        await reload();
        const withInstallments = selected.value.some((i) => i.installmentTotal && i.installmentNumber < i.installmentTotal);
        toast.add({
            severity: 'success',
            summary: `Se cargaron ${r.created} movimientos en ${card.value.name}`,
            detail: withInstallments ? 'Las cuotas que faltan quedaron en los resúmenes siguientes.' : undefined,
            life: 4000
        });
        router.push(`/tarjetas/${result.value.cardId}/${result.value.statementMonth}`);
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 4000 });
    } finally {
        saving.value = false;
    }
}
</script>

<template>
    <div class="flex flex-col gap-4">
        <Card v-if="!cards.length">
            <template #content>
                <p class="m-0 text-muted-color">Primero cargá una tarjeta. <router-link to="/tarjetas?nueva=1">Agregar tarjeta</router-link></p>
            </template>
        </Card>

        <!-- Paso 1 -->
        <Card v-else-if="!items">
            <template #content>
                <div class="flex flex-col gap-4">
                    <p class="m-0 text-muted-color">Subí el PDF del resumen o pegá los consumos. Reconocemos la tarjeta, el mes, las cuotas, los dólares y las devoluciones; antes de cargar revisás todo.</p>

                    <SelectButton
                        v-model="mode"
                        :options="[
                            { label: 'Subir PDF', value: 'file', icon: 'pi pi-file-pdf' },
                            { label: 'Pegar texto', value: 'text', icon: 'pi pi-clipboard' }
                        ]"
                        optionLabel="label"
                        optionValue="value"
                        :allowEmpty="false"
                        fluid
                    >
                        <template #option="{ option }"><i :class="option.icon" class="mr-2" />{{ option.label }}</template>
                    </SelectButton>

                    <label
                        v-if="mode === 'file'"
                        class="drop flex flex-col items-center justify-center gap-2 p-8 rounded-xl cursor-pointer text-center"
                        :class="{ 'drop-on': dragging, 'drop-done': file }"
                        @dragover.prevent="dragging = true"
                        @dragleave.prevent="dragging = false"
                        @drop.prevent="onDrop"
                    >
                        <i :class="file ? 'pi pi-check-circle' : 'pi pi-file-pdf'" class="text-4xl" />
                        <span v-if="file" class="font-medium break-all">{{ file.name }}</span>
                        <span v-else class="font-medium">Tocá para elegir el PDF<span class="hidden md:inline"> o arrastralo acá</span></span>
                        <small class="text-muted-color">{{ file ? 'Tocá para cambiarlo' : 'Se lee en tu dispositivo: el archivo no se sube a ningún lado' }}</small>
                        <input type="file" accept="application/pdf" class="hidden" @change="pick($event.target.files?.[0])" />
                    </label>

                    <div v-else class="flex flex-col gap-2">
                        <Textarea v-model="text" rows="10" placeholder="Copiá los consumos del resumen (del PDF o del home banking) y pegalos acá. Cada renglón con fecha, descripción y monto." class="font-mono text-sm" fluid />
                        <small class="text-muted-color">Si copiás también el encabezado (nombre de la tarjeta y fecha de cierre), los reconocemos solos.</small>
                    </div>

                    <Message v-if="error" severity="error" size="small">{{ error }}</Message>

                    <div class="flex justify-end">
                        <Button label="Leer resumen" icon="pi pi-arrow-right" iconPos="right" :loading="reading" :disabled="mode === 'file' ? !file : !text.trim()" @click="read" />
                    </div>
                </div>
            </template>
        </Card>

        <!-- Paso 2 -->
        <template v-else>
            <Card>
                <template #content>
                    <div class="flex flex-col gap-3">
                        <div class="flex items-center gap-2">
                            <Button icon="pi pi-arrow-left" text rounded severity="secondary" aria-label="Volver" @click="back" />
                            <span class="font-semibold flex-1">Se carga en</span>
                            <ProgressSpinner v-if="refreshing" style="width: 1.25rem; height: 1.25rem" strokeWidth="6" />
                        </div>
                        <div class="chip-row" role="radiogroup" aria-label="Tarjeta">
                            <button
                                v-for="c in cards"
                                :key="c.id"
                                type="button"
                                role="radio"
                                :aria-checked="c.id === result.cardId"
                                class="card-chip"
                                :class="{ on: c.id === result.cardId }"
                                :disabled="refreshing"
                                @click="chooseCard(c.id)"
                            >
                                <span class="swatch" :style="{ background: c.color || 'var(--p-primary-color)' }"><i class="pi pi-credit-card" /></span>
                                <span class="truncate">{{ c.name }}</span>
                                <Tag v-if="c.id === result.cardId && result.detected.card" value="Detectada" severity="success" class="text-xs! py-0!" />
                            </button>
                        </div>
                        <div class="chip-row" role="radiogroup" aria-label="Resumen">
                            <button
                                v-for="m in months"
                                :key="m.value"
                                type="button"
                                role="radio"
                                :aria-checked="m.value === result.statementMonth"
                                class="month-chip"
                                :class="{ on: m.value === result.statementMonth }"
                                :disabled="refreshing"
                                @click="chooseMonth(m.value)"
                            >
                                <span class="capitalize">{{ m.label }}</span>
                                <small v-if="m.note">{{ m.note }}</small>
                            </button>
                        </div>
                        <small class="text-muted-color">
                            <template v-if="result.detected.month">Resumen deducido del texto. </template>
                            {{ result.existing ? `Ese resumen ya tiene ${result.existing} ${result.existing === 1 ? 'movimiento cargado' : 'movimientos cargados'}: los que coinciden quedan sin marcar.` : 'Ese resumen todavía no tiene movimientos.' }}
                        </small>
                    </div>
                </template>
            </Card>

            <div class="chip-row">
                <button v-for="f in FILTERS" :key="f.value" type="button" class="filter-chip" :class="{ on: filter === f.value }" @click="filter = f.value">
                    {{ f.label }} <b>{{ counts[f.value] }}</b>
                </button>
            </div>

            <Card :pt="{ body: { class: 'p-0!' } }" class="overflow-hidden">
                <template #content>
                    <div class="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-surface text-sm">
                        <Checkbox :modelValue="allShownSelected" binary inputId="imp-all" @update:modelValue="toggleShown" />
                        <label for="imp-all">{{ filter === 'all' ? 'Todos' : 'Todos estos' }}</label>
                        <div v-if="filter === 'uncat' && shown.some((i) => !i.categoryId)" class="ml-auto flex items-center gap-2 w-full sm:w-72">
                            <CategorySelect v-model="bulkCategory" kind="expense" inputId="imp-bulk" placeholder="Poner a todos…" @update:modelValue="applyBulk" />
                        </div>
                    </div>
                    <p v-if="!shown.length" class="m-0 p-6 text-center text-muted-color">No queda ninguno sin categoría.</p>
                    <div v-for="it in shown" :key="it.line" class="flex flex-col sm:flex-row sm:items-center gap-2 px-4 py-3 border-b border-surface last:border-b-0 transition-opacity" :class="{ 'opacity-50': !it.selected }">
                        <div class="flex items-start gap-3 flex-1 min-w-0">
                            <Checkbox :modelValue="it.selected" binary :inputId="`imp-${it.line}`" class="mt-1" @update:modelValue="(v) => toggle(it, v)" />
                            <div class="flex-1 min-w-0 flex flex-col gap-1">
                                <InputText v-model="it.description" size="small" fluid :aria-label="`Descripción del renglón ${it.line}`" />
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
                        <div class="sm:w-88 pl-8 sm:pl-0 flex items-center gap-2">
                            <div class="flex-1 min-w-0">
                                <CategorySelect v-if="it.kind === 'expense'" v-model="it.categoryId" kind="expense" :inputId="`imp-cat-${it.line}`" />
                                <span v-else class="text-sm text-muted-color">{{ categoryLabel(it.categoryName, it.categoryParentName) }}</span>
                            </div>
                            <Select v-model="it.currency" :options="currencyOptions" class="cur-select shrink-0" :aria-label="`Moneda del renglón ${it.line}`" />
                        </div>
                        <span class="amount font-semibold hidden sm:block w-32 text-right" :class="{ 'text-green-600 dark:text-green-400': it.kind === 'income' }">{{ it.kind === 'income' ? '−' : '' }}{{ money(it.amount, it.currency) }}</span>
                    </div>
                </template>
            </Card>

            <div class="commit-bar">
                <div class="flex flex-col min-w-0">
                    <small class="text-muted-color truncate">{{ selected.length }} de {{ items.length }} · {{ card?.name }} · <span class="capitalize">{{ monthName(result.statementMonth) }}</span></small>
                    <div class="flex flex-wrap gap-x-3">
                        <b v-for="(v, cur) in totals" :key="cur" class="amount">{{ money(v, cur) }}</b>
                    </div>
                </div>
                <Button :label="`Cargar ${selected.length}`" icon="pi pi-check" class="shrink-0" :disabled="!selected.length || refreshing" :loading="saving" @click="commit" />
            </div>
        </template>
    </div>
</template>

<style scoped>
.drop {
    border: 2px dashed var(--p-content-border-color);
    color: var(--p-text-muted-color);
    transition:
        background-color 0.15s,
        border-color 0.15s;
}
.drop:hover,
.drop-on {
    background: var(--p-content-hover-background);
    border-color: var(--p-primary-color);
}
.drop-done {
    border-style: solid;
    border-color: var(--p-primary-color);
    color: var(--p-primary-color);
}
.chip-row {
    display: flex;
    gap: 0.5rem;
    overflow-x: auto;
    scrollbar-width: none;
    padding-bottom: 2px;
}
.chip-row::-webkit-scrollbar {
    display: none;
}
.card-chip,
.month-chip,
.filter-chip {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    flex-shrink: 0;
    border: 1px solid var(--p-content-border-color);
    background: var(--p-content-background);
    color: var(--p-text-color);
    border-radius: 999px;
    cursor: pointer;
    font: inherit;
    transition:
        background-color 0.15s,
        border-color 0.15s;
}
.card-chip {
    padding: 0.3rem 0.8rem 0.3rem 0.3rem;
    max-width: 16rem;
}
.month-chip {
    padding: 0.45rem 0.9rem;
    flex-direction: column;
    gap: 0;
    line-height: 1.15;
    border-radius: 0.9rem;
}
.month-chip small {
    font-size: 0.68rem;
    color: var(--p-text-muted-color);
}
.filter-chip {
    padding: 0.35rem 0.8rem;
    font-size: 0.875rem;
}
.filter-chip b {
    font-variant-numeric: tabular-nums;
    color: var(--p-text-muted-color);
}
.card-chip.on,
.month-chip.on,
.filter-chip.on {
    border-color: var(--p-primary-color);
    background: color-mix(in srgb, var(--p-primary-color) 12%, var(--p-content-background));
    font-weight: 600;
}
.card-chip:disabled,
.month-chip:disabled {
    cursor: wait;
}
.cur-select {
    width: 5.75rem;
}
.swatch {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 1.9rem;
    height: 1.9rem;
    border-radius: 999px;
    color: #fff;
    font-size: 0.8rem;
    flex-shrink: 0;
}
.commit-bar {
    position: sticky;
    bottom: 5.5rem;
    z-index: 5;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.75rem 0.75rem 0.75rem 1rem;
    border-radius: 1rem;
    background: var(--p-content-background);
    border: 1px solid var(--p-content-border-color);
    box-shadow: 0 8px 24px rgb(0 0 0 / 0.12);
}
@media (min-width: 1024px) {
    .commit-bar {
        bottom: 1rem;
    }
}
</style>
