<script setup>
import Confetti from '@/components/art/Confetti.vue';
import Spot from '@/components/art/Spot.vue';
import KeypadSheet from '@/components/KeypadSheet.vue';
import AmountInput from '@/components/AmountInput.vue';
import CatDot from '@/components/CatDot.vue';
import { usePrefs } from '@/service/prefs';
import { evalExpr, hasOps, prettyExpr } from '@/utils/keypadExpr';
import CategorySelect from '@/components/CategorySelect.vue';
import NewCategoryDialog from '@/components/NewCategoryDialog.vue';
import DescriptionInput from '@/components/DescriptionInput.vue';
import PriceHint from '@/components/PriceHint.vue';
import { useAutoCategory } from '@/service/autoCategory';
import { apiService } from '@/service/api';
import { checkBudget } from '@/service/budgetCheck';
import { emojiOf, useCatalog } from '@/service/catalog';
import { useRates } from '@/service/rates';
import { accountType, categoryLabel, money, toDateStr } from '@/utils/format';
import { useToast } from 'primevue/usetoast';
import { computed, nextTick, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

// Carga rápida: la pantalla que abre el acceso directo del celular. Monto grande,
// las categorías que más usás y el último medio de pago ya elegido, para cargar
// un gasto en pocos toques.
const route = useRoute();
const router = useRouter();
const toast = useToast();
const { catalog, reload } = useCatalog();

const kind = ref(route.query.tipo === 'ingreso' ? 'income' : 'expense');
const KINDS = [
    { label: 'Gasto', value: 'expense' },
    { label: 'Ingreso', value: 'income' }
];
const INSTALLMENTS = [1, 3, 6, 12];

const quick = ref({ categories: [], last: null });
const form = ref({});
const autoCat = useAutoCategory(form, kind);
const otherCategory = ref(false);
const dateMode = ref('today');
const saving = ref(false);
const error = ref(null);
const saved = ref(null);
const amountWrap = ref();

const activeCards = computed(() => catalog.cards.filter((c) => !c.archived));
const activeAccounts = computed(() => catalog.accounts.filter((a) => !a.archived));
const sources = computed(() => [
    ...(kind.value === 'expense' ? activeCards.value.map((c) => ({ key: `card:${c.id}`, label: c.name, icon: 'pi pi-credit-card', card: c })) : []),
    ...activeAccounts.value.map((a) => ({ key: `acc:${a.id}`, label: a.name, sub: a.currency, icon: accountType(a.type).icon, account: a }))
]);
const source = computed(() => sources.value.find((s) => s.key === form.value.source) ?? null);
const newCategory = ref(false);
const isRefund = computed(() => Boolean(source.value?.card) && Boolean(form.value.refund));
const isAdjustment = computed(() => Boolean(form.value.adjustment) && !isRefund.value);
// Moneda del precio (se puede elegir) y moneda en que se cobra: la de la cuenta;
// en tarjeta, la del precio o la de la tarjeta si la cobra en su moneda.
const ownCurrency = computed(() => source.value?.card?.currency ?? source.value?.account?.currency ?? 'ARS');
const currencyOptions = computed(() => (source.value ? [...new Set([ownCurrency.value, ownCurrency.value === 'USD' ? 'ARS' : 'USD'])] : []));
const currency = computed(() => form.value.currency || ownCurrency.value);
const chargeCurrency = computed(() => (source.value?.card && form.value.payIn !== 'local' ? currency.value : ownCurrency.value));
const converting = computed(() => currency.value !== chargeCurrency.value);

const { load: loadRates, factor: rateFactor, rates } = useRates();
const chargedTouched = ref(false);
const factor = computed(() => (rates.value ? rateFactor(currency.value, chargeCurrency.value) : null));
watch([() => form.value.amount, currency, chargeCurrency, factor], () => {
    if (!converting.value || chargedTouched.value || !form.value.amount || !factor.value) return;
    form.value.charged = Math.round(form.value.amount * factor.value * 100) / 100;
});
const categoryName = computed(() => {
    const c = catalog.categories.find((x) => x.id === form.value.categoryId);
    return c ? categoryLabel(c.name, c.parentName) : null;
});

// Teclado de la app (se puede apagar): el monto se arma como en una calculadora.
const prefs = usePrefs();
const expr = ref('');
const keypadOpen = ref(true);
// Como en AmountInput: el teclado de la app es para pantallas táctiles; en la compu se escribe el monto.
const touch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches;
const useKeypad = computed(() => prefs.keypad && touch);
watch(expr, (v) => (form.value.amount = evalExpr(v) || null));
// Si el monto cambia por otro lado (por ejemplo, al elegir una descripción anterior).
watch(
    () => form.value.amount,
    (v) => {
        if ((v ?? 0) !== evalExpr(expr.value)) expr.value = v ? String(v).replace('.', ',') : '';
    }
);
const shownAmount = computed(() => (hasOps(expr.value) ? (form.value.amount ?? 0).toLocaleString('es-AR', { maximumFractionDigits: 2 }) : prettyExpr(expr.value)));
// Sin el formulario a la vista (pantalla de guardado) el teclado no tiene sentido.
watch(saved, (v) => v && (keypadOpen.value = false));

function defaultSource() {
    const last = quick.value.last;
    const key = last?.cardId ? `card:${last.cardId}` : last?.accountId ? `acc:${last.accountId}` : null;
    if (key && sources.value.some((s) => s.key === key)) return key;
    return sources.value[0]?.key ?? null;
}

function reset() {
    autoCat.reset();
    form.value = {
        amount: null,
        description: '',
        categoryId: null,
        source: defaultSource(),
        // Siempre arranca en la moneda de la cuenta o tarjeta: copiar la del último
        // gasto (ej. una suscripción en dólares) hacía cargar pesos como dólares.
        currency: null,
        payIn: 'same',
        charged: null,
        installments: 1,
        // En tarjeta: te devolvieron plata (se carga como devolución, resta del resumen).
        refund: false,
        // Ajuste: mueve el saldo pero no cuenta como gasto ni ingreso (ej. plata perdida).
        adjustment: false,
        date: new Date()
    };
    otherCategory.value = false;
    chargedTouched.value = false;
    expr.value = '';
    keypadOpen.value = true;
    dateMode.value = 'today';
    error.value = null;
    if (!useKeypad.value) nextTick(() => amountWrap.value?.querySelector('input')?.focus());
}

async function loadQuick() {
    quick.value = await apiService.getQuick(kind.value).catch(() => ({ categories: [], last: null }));
    reset();
}

onMounted(async () => {
    if (!catalog.loaded) await reload().catch(() => {});
    loadRates();
    await loadQuick();
});
watch(kind, (k) => {
    router.replace({ query: { tipo: k === 'income' ? 'ingreso' : 'gasto' } });
    saved.value = null;
    loadQuick();
});

// Al cambiar de medio de pago, la moneda vuelve a la de la tarjeta.
watch(
    () => form.value.source,
    (v, old) => {
        if (old !== undefined && v !== old) {
            form.value.currency = null;
            form.value.payIn = 'same';
            form.value.installments = 1;
            form.value.refund = false;
        }
    }
);

function pickCategory(id) {
    form.value.categoryId = form.value.categoryId === id ? null : id;
    otherCategory.value = false;
}
// Al elegir una descripción anterior se completa como la última vez.
function pick(s) {
    const f = form.value;
    if (s.categoryId && catalog.categories.some((c) => c.id === s.categoryId && !c.archived)) f.categoryId = s.categoryId;
    const key = s.cardId ? `card:${s.cardId}` : s.accountId ? `acc:${s.accountId}` : null;
    if (key && sources.value.some((x) => x.key === key)) {
        f.source = key;
        if (s.cardId) nextTick(() => (f.currency = s.currency));
    }
    if (!f.amount && s.lastAmount) f.amount = s.lastAmount;
}
const topIds = computed(() => new Set(quick.value.categories.map((c) => c.id)));
const showSelected = computed(() => form.value.categoryId && !topIds.value.has(form.value.categoryId) && !otherCategory.value);

function setDate(mode) {
    dateMode.value = mode;
    const d = new Date();
    if (mode === 'yesterday') d.setDate(d.getDate() - 1);
    if (mode !== 'other') form.value.date = d;
}

async function save() {
    error.value = null;
    const f = form.value;
    if (!f.amount) return (error.value = 'Ingresá el monto');
    if (!source.value) return (error.value = 'Elegí con qué pagaste');
    if (converting.value && !f.charged) return (error.value = `Ingresá cuánto te cobraron en ${chargeCurrency.value}`);
    saving.value = true;
    try {
        const body = { kind: isRefund.value ? 'income' : kind.value, date: toDateStr(f.date), description: f.description, amount: f.amount };
        if (f.categoryId && !isRefund.value && !isAdjustment.value) body.categoryId = f.categoryId;
        if (isAdjustment.value) body.adjustment = true;
        if (converting.value) Object.assign(body, { amount: f.charged, originalAmount: f.amount, originalCurrency: currency.value });
        if (source.value.card) {
            Object.assign(body, { cardId: source.value.card.id, currency: chargeCurrency.value });
            if (f.installments > 1 && !isRefund.value && !isAdjustment.value) body.installments = f.installments;
        } else {
            body.accountId = source.value.account.id;
        }
        await apiService.createTransaction(body);
        saved.value = { amount: f.amount, currency: currency.value, charged: converting.value ? { amount: f.charged, currency: chargeCurrency.value } : null, description: f.description, category: isRefund.value ? null : isAdjustment.value ? 'Ajuste' : categoryName.value, source: source.value.label, installments: isRefund.value || isAdjustment.value ? 1 : f.installments, refund: isRefund.value };
        checkBudget(toast, body, catalog.categories);
        reload().catch(() => {});
        quick.value.last = { cardId: body.cardId ?? null, accountId: body.accountId ?? null, currency: form.value.currency, payIn: form.value.payIn };
    } catch (err) {
        error.value = err.message;
    } finally {
        saving.value = false;
    }
}

function another() {
    saved.value = null;
    reset();
}
</script>

<template>
    <div class="min-h-screen flex flex-col bg-surface-50 dark:bg-surface-950">
        <header class="sticky top-0 z-10 flex items-center gap-2 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] bg-surface-0/90 dark:bg-surface-900/90 backdrop-blur border-b border-surface">
            <Button icon="pi pi-times" text rounded severity="secondary" aria-label="Cerrar" @click="router.push('/')" />
            <h1 class="m-0 text-lg font-semibold flex-1">Carga rápida</h1>
            <SelectButton v-model="kind" :options="KINDS" optionLabel="label" optionValue="value" :allowEmpty="false" size="small" />
        </header>

        <main class="flex-1 w-full max-w-md mx-auto p-4 pb-32 flex flex-col gap-5">
            <div v-if="!catalog.loaded" class="flex flex-col gap-4">
                <Skeleton height="5rem" />
                <Skeleton height="10rem" />
            </div>

            <Message v-else-if="!sources.length" severity="info">
                Primero cargá una cuenta o una tarjeta.
                <router-link to="/cuentas" class="font-semibold">Ir a cuentas</router-link>
            </Message>

            <!-- Listo: resumen de lo cargado -->
            <div v-else-if="saved" class="relative flex flex-col items-center text-center gap-3 pt-10">
                <Confetti :count="22" />
                <Spot name="check" class="pop" />
                <div class="font-semibold text-lg -mb-2">{{ saved.refund ? '¡Listo, devolución cargada!' : '¡Listo, cargado!' }}</div>
                <div class="text-2xl font-semibold amount">{{ money(saved.amount, saved.currency) }}</div>
                <div v-if="saved.charged" class="text-sm text-muted-color -mt-2">te cobraron {{ money(saved.charged.amount, saved.charged.currency) }}</div>
                <div class="text-muted-color">
                    {{ [saved.description, saved.category, saved.source, saved.installments > 1 ? `${saved.installments} cuotas` : null].filter(Boolean).join(' · ') }}
                </div>
                <div class="flex flex-col gap-2 w-full mt-4">
                    <Button label="Cargar otro" icon="pi pi-plus" size="large" @click="another" />
                    <Button label="Ir al resumen" severity="secondary" outlined @click="router.push('/')" />
                </div>
            </div>

            <form v-else class="flex flex-col gap-5" @submit.prevent="save">
                <div ref="amountWrap" class="amount-box relative flex flex-col items-center gap-1">
                    <label for="q-amount" class="text-sm text-muted-color">{{ kind === 'income' ? 'Cuánto entró' : isRefund ? 'Cuánto te devolvieron' : 'Cuánto gastaste' }} ({{ currency }})</label>
                    <button
                        v-if="touch"
                        type="button"
                        class="kb-toggle"
                        data-keypad-trigger="main"
                        :aria-label="prefs.keypad ? 'Usar el teclado del celular' : 'Usar el teclado de la app'"
                        v-tooltip.left="prefs.keypad ? 'Usar el teclado del celular' : 'Usar el teclado de la app'"
                        @click="prefs.keypad = !prefs.keypad; keypadOpen = true"
                    >
                        <i class="pi" :class="prefs.keypad ? 'pi-mobile' : 'pi-calculator'" />
                    </button>
                    <button v-if="useKeypad" id="q-amount" type="button" class="amount-display" :class="{ active: keypadOpen }" data-keypad-trigger="main" @click="keypadOpen = true">
                        <small v-if="hasOps(expr)" class="expr amount">{{ prettyExpr(expr) }}</small>
                        <span class="amount-big amount" :class="{ empty: !expr }">{{ hasOps(expr) ? '= ' : '' }}{{ expr ? shownAmount : '0' }}<span v-if="keypadOpen" class="caret" /></span>
                    </button>
                    <InputNumber
                        v-else
                        v-model="form.amount"
                        inputId="q-amount"
                        mode="decimal"
                        locale="es-AR"
                        :minFractionDigits="0"
                        :maxFractionDigits="2"
                        :min="0"
                        placeholder="0"
                        fluid
                        :inputClass="'amount-input amount'"
                    />
                </div>
                <KeypadSheet
                    v-if="useKeypad"
                    v-model="expr"
                    v-model:open="keypadOpen"
                    :label="kind === 'income' ? 'Cuánto entró' : 'Cuánto gastaste'"
                    :currency="currency"
                    triggerKey="main"
                />

                <div class="flex flex-col gap-2" @focusin="keypadOpen = false">
                    <label for="q-desc" class="text-sm text-muted-color">Descripción</label>
                    <DescriptionInput v-model="form.description" inputId="q-desc" :kind="kind" placeholder="Ej: Kiosco" @pick="pick" />
                    <PriceHint :price="autoCat.price.value" :canUse="!form.amount" @use="(l) => (form.amount = l.amount)" />
                </div>

                <div v-if="!isRefund && !isAdjustment" class="flex flex-col gap-2">
                    <span class="text-sm text-muted-color flex items-center gap-2">
                        Categoría
                        <Transition name="fade"><span v-if="autoCat.auto.value" class="auto-tag"><i class="pi pi-sparkles" /> Elegida por la descripción</span></Transition>
                    </span>
                    <div class="flex flex-wrap gap-2">
                        <button
                            v-for="c in quick.categories"
                            :key="c.id"
                            type="button"
                            class="chip"
                            :class="{ 'chip-on': form.categoryId === c.id }"
                            @click="pickCategory(c.id)"
                        >
                            <span v-if="emojiOf(c.id)" class="text-base leading-none">{{ emojiOf(c.id) }}</span><span v-else class="w-2 h-2 rounded-full shrink-0" :style="{ background: c.color || '#94a3b8' }" />{{ c.name }}
                        </button>
                        <button v-if="showSelected" type="button" class="chip chip-on" @click="otherCategory = true">{{ categoryName }}</button>
                        <button type="button" class="chip" :class="{ 'chip-on': otherCategory }" @click="otherCategory = !otherCategory">
                            <i class="pi pi-search text-xs" />{{ quick.categories.length ? 'Otra' : 'Elegir' }}
                        </button>
                        <button type="button" class="chip chip-new" @click="newCategory = true"><i class="pi pi-plus text-xs" />Nueva</button>
                    </div>
                    <CategorySelect v-if="otherCategory" v-model="form.categoryId" :kind="kind" placeholder="Buscar categoría" @update:modelValue="otherCategory = false" />
                    <NewCategoryDialog v-model:visible="newCategory" :kind="kind" @created="(id) => ((form.categoryId = id), (otherCategory = false))" />
                </div>

                <div class="flex flex-col gap-2">
                    <span class="text-sm text-muted-color">{{ kind === 'income' ? 'Entra en' : isRefund ? 'Te lo devolvieron en' : 'Pagado con' }}</span>
                    <div class="flex gap-2 overflow-x-auto pb-1 -mx-4 px-4">
                        <button v-for="s in sources" :key="s.key" type="button" class="chip shrink-0" :class="{ 'chip-on': form.source === s.key }" @click="form.source = s.key">
                            <i :class="s.icon" class="text-xs" />{{ s.label }}<span v-if="s.sub" class="opacity-70 text-xs">{{ s.sub }}</span>
                        </button>
                    </div>
                    <div v-if="source" class="flex flex-wrap items-center gap-2">
                        <SelectButton v-if="currencyOptions.length > 1" :modelValue="currency" :options="currencyOptions" :allowEmpty="false" size="small" @update:modelValue="(v) => (form.currency = v)" />
                        <button v-if="source.card && kind === 'expense' && !form.adjustment" type="button" class="chip refund-chip" :class="{ 'chip-on': form.refund }" @click="form.refund = !form.refund">
                            <i class="pi pi-replay text-xs" />Devolución
                        </button>
                        <template v-if="source.card && kind === 'expense' && !isRefund && !isAdjustment">
                            <button v-for="n in INSTALLMENTS" :key="n" type="button" class="chip" :class="{ 'chip-on': form.installments === n }" @click="form.installments = n">
                                {{ n === 1 ? '1 pago' : `${n} cuotas` }}
                            </button>
                        </template>
                    </div>
                    <div v-if="source?.card && currency !== ownCurrency" class="flex flex-wrap items-center gap-2">
                        <span class="text-sm text-muted-color">Te lo cobran</span>
                        <button type="button" class="chip" :class="{ 'chip-on': form.payIn !== 'local' }" @click="form.payIn = 'same'">En {{ currency }}</button>
                        <button type="button" class="chip" :class="{ 'chip-on': form.payIn === 'local' }" @click="form.payIn = 'local'">En {{ ownCurrency }}</button>
                    </div>
                    <div v-if="converting" class="charged-box">
                        <label for="q-charged" class="text-sm text-muted-color">{{ kind === 'income' || isRefund ? 'Te acreditaron' : 'Te cobraron' }} en {{ chargeCurrency }}</label>
                        <AmountInput inputId="q-charged" v-model="form.charged" label="Te cobraron" :currency="chargeCurrency" @input="chargedTouched = true" />
                        <small v-if="!chargedTouched && factor && form.charged" class="text-muted-color">Calculado con el dólar MEP. Cambialo si te cobraron otro valor.</small>
                    </div>
                </div>

                <div class="flex flex-col gap-2">
                    <span class="text-sm text-muted-color">Fecha</span>
                    <div class="flex flex-wrap items-center gap-2">
                        <button type="button" class="chip" :class="{ 'chip-on': dateMode === 'today' }" @click="setDate('today')">Hoy</button>
                        <button type="button" class="chip" :class="{ 'chip-on': dateMode === 'yesterday' }" @click="setDate('yesterday')">Ayer</button>
                        <button type="button" class="chip" :class="{ 'chip-on': dateMode === 'other' }" @click="setDate('other')">Otra</button>
                        <DatePicker v-if="dateMode === 'other'" v-model="form.date" dateFormat="dd/mm/yy" :maxDate="new Date()" class="w-36" inputClass="w-full" />
                    </div>
                </div>

                <label v-if="!isRefund" class="adjust-row" for="q-adjust">
                    <span class="flex flex-col flex-1 min-w-0">
                        <span class="font-medium">Es un ajuste</span>
                        <small class="text-muted-color">{{ kind === 'income' ? 'Suma al saldo pero no cuenta como ingreso (ej. plata que encontraste).' : 'Resta del saldo pero no cuenta como gasto (ej. plata que perdiste).' }}</small>
                    </span>
                    <!-- Igual que en el formulario de movimientos: un interruptor a la derecha. -->
                    <ToggleSwitch v-model="form.adjustment" inputId="q-adjust" />
                </label>

                <Message v-if="error" severity="error" size="small">{{ error }}</Message>
                <!-- Lugar para poder ver todo el formulario con el teclado abierto. -->
                <div class="kp-spacer" :class="{ on: useKeypad && keypadOpen }" aria-hidden="true" />

                <div class="fixed bottom-0 inset-x-0 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] bg-surface-0/95 dark:bg-surface-900/95 backdrop-blur border-t border-surface">
                    <div class="max-w-md mx-auto">
                        <Button type="submit" :label="isRefund ? 'Guardar devolución' : isAdjustment ? 'Guardar ajuste' : kind === 'income' ? 'Guardar ingreso' : 'Guardar gasto'" icon="pi pi-check" size="large" fluid  :loading="saving" />
                    </div>
                </div>
            </form>
        </main>
    </div>
</template>

<style scoped>
.kp-spacer {
    height: 0;
    margin-top: -1.25rem;
    transition: height 0.3s ease;
}
.kp-spacer.on {
    height: 14rem;
}
.chip {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.5rem 0.85rem;
    border-radius: 999px;
    border: 1px solid var(--p-content-border-color);
    background: var(--p-content-background);
    color: var(--p-text-color);
    font-size: 0.9rem;
    cursor: pointer;
    white-space: nowrap;
}
.chip:active {
    transform: scale(0.96);
}
.amount-box {
    background: var(--p-content-background);
    border: 1px solid var(--p-content-border-color);
    border-radius: 1.25rem;
    padding: 0.9rem 1rem 0.6rem;
}
.amount-box :deep(.amount-input) {
    border: 0;
    box-shadow: none;
    background: transparent;
    text-align: center;
    font-size: 2.6rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    padding: 0.2rem 0;
}
.pop {
    animation: pop 0.45s cubic-bezier(0.2, 1.4, 0.4, 1) both;
}
@keyframes pop {
    from {
        transform: scale(0.6);
        opacity: 0;
    }
}
.chip-new {
    border-style: dashed;
    color: var(--p-primary-color);
}
.adjust-row {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.75rem 1rem;
    border: 1px solid var(--p-content-border-color);
    border-radius: 1rem;
    cursor: pointer;
    transition: border-color 0.15s, background-color 0.15s;
}
.adjust-row:has([data-p-checked='true']),
.adjust-row:has(:checked) {
    border-color: var(--p-primary-color);
    background: color-mix(in srgb, var(--p-primary-color) 8%, transparent);
}
.refund-chip.chip-on {
    background: #10b981;
    border-color: #10b981;
    color: #fff;
}
.chip-on {
    background: var(--p-primary-600);
    border-color: var(--p-primary-color);
    color: #fff;
}
.charged-box {
    display: flex;
    flex-direction: column;
    gap: 0.4rem;
    padding: 0.85rem;
    border-radius: 1rem;
    background: color-mix(in srgb, var(--p-primary-color) 8%, transparent);
    border: 1px dashed color-mix(in srgb, var(--p-primary-color) 35%, transparent);
    animation: fade-up 0.3s ease both;
}
.kb-toggle {
    position: absolute;
    top: 0.55rem;
    right: 0.55rem;
    width: 2.1rem;
    height: 2.1rem;
    border: 0;
    border-radius: 0.7rem;
    background: transparent;
    color: var(--p-text-muted-color);
    cursor: pointer;
}
.kb-toggle:hover {
    background: var(--p-content-hover-background);
    color: var(--p-primary-color);
}
.amount-display {
    display: flex;
    flex-direction: column;
    align-items: center;
    width: 100%;
    border: 0;
    background: transparent;
    color: var(--p-text-color);
    cursor: pointer;
    padding: 0.2rem 0 0.3rem;
    font: inherit;
}
.amount-display .expr {
    color: var(--p-text-muted-color);
    font-size: 0.95rem;
    min-height: 1.2rem;
}
.amount-big {
    font-size: 2.6rem;
    font-weight: 800;
    letter-spacing: -0.02em;
    line-height: 1.15;
    display: inline-flex;
    align-items: center;
}
.amount-big.empty {
    color: var(--p-text-muted-color);
    opacity: 0.6;
}
.caret {
    width: 3px;
    height: 2.2rem;
    margin-left: 0.2rem;
    border-radius: 2px;
    background: var(--p-primary-600);
    animation: caret-blink 1s steps(1) infinite;
}
@keyframes caret-blink {
    50% {
        opacity: 0;
    }
}
</style>
