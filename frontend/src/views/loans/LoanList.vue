<script setup>
import Spot from '@/components/art/Spot.vue';
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { useCatalog } from '@/service/catalog';
import { useReminders } from '@/service/reminders';
import { CURRENCIES, daysFromToday, fromDateStr, money, shortDate, toDateStr } from '@/utils/format';
import { useConfirm } from 'primevue/useconfirm';
import { useToast } from 'primevue/usetoast';
import { computed, ref, watch } from 'vue';

// Préstamos: lo que prestaste (te deben) y lo que te prestaron (debés), con las
// devoluciones que se van haciendo. Si la plata sale o entra de una cuenta, se
// mueve el saldo de esa cuenta sin contarlo como gasto ni ingreso.
const toast = useToast();
const confirm = useConfirm();
const { user } = useAuthStore();
const { catalog, reload } = useCatalog();
const { load: loadReminders } = useReminders();

const data = ref(null);
const error = ref(null);
async function load() {
    error.value = null;
    try {
        data.value = await apiService.getLoans();
    } catch (err) {
        error.value = err.message;
    }
}
watch(() => catalog.version, load, { immediate: true });

// Después de cada cambio: las cuentas (cambió su saldo), la lista y los avisos.
async function refresh() {
    await Promise.all([reload(), loadReminders()]);
}

const filter = ref('open');
const open = computed(() => data.value?.items.filter((l) => !l.settled) ?? []);
const settled = computed(() => data.value?.items.filter((l) => l.settled) ?? []);
const shown = computed(() => (filter.value === 'open' ? open.value : settled.value));
const FILTERS = computed(() => [
    { label: `Pendientes${open.value.length ? ` (${open.value.length})` : ''}`, value: 'open' },
    { label: `Saldados${settled.value.length ? ` (${settled.value.length})` : ''}`, value: 'settled' }
]);
const people = computed(() => [...new Set((data.value?.items ?? []).map((l) => l.person))]);

const DIRECTIONS = [
    { label: 'Presté', value: 'lent' },
    { label: 'Me prestaron', value: 'borrowed' }
];
const isLent = (l) => l.direction === 'lent';
const subtitle = (l) => `${isLent(l) ? 'Le prestaste' : 'Te prestó'} · ${shortDate(l.date)}`;
const tone = (l) => (isLent(l) ? '#10b981' : '#f97316');
const initial = (name) => name.trim().charAt(0).toUpperCase();

// Línea de la fecha de devolución.
function dueText(l) {
    if (l.settled) return { text: isLent(l) ? 'Te devolvió todo' : 'Devolviste todo', cls: 'text-green-600 dark:text-green-400', icon: 'pi pi-check-circle' };
    if (!l.dueDate) return null;
    const d = daysFromToday(l.dueDate);
    if (d < 0) return { text: `Venció hace ${-d} ${d === -1 ? 'día' : 'días'} (${shortDate(l.dueDate)})`, cls: 'text-red-500', icon: 'pi pi-exclamation-circle' };
    if (d === 0) return { text: 'Vence hoy', cls: 'text-orange-500', icon: 'pi pi-clock' };
    if (d === 1) return { text: 'Vence mañana', cls: 'text-orange-500', icon: 'pi pi-clock' };
    return { text: `Vence el ${shortDate(l.dueDate)}`, cls: 'text-muted-color', icon: 'pi pi-calendar' };
}

const accountsIn = (currency) => catalog.accounts.filter((a) => !a.archived && a.currency === currency);
const NO_ACCOUNT = { id: null, name: 'Ninguna (efectivo u otra)' };
const accountOptions = (currency) => [...accountsIn(currency), NO_ACCOUNT];

// Alta.
const creating = ref(null);
const saving = ref(false);
function openNew(direction = 'lent') {
    const currency = user.value?.baseCurrency ?? 'ARS';
    // Arranca sin cuenta: mover el saldo de una cuenta lo elige la persona.
    creating.value = { direction, person: '', amount: null, currency, date: new Date(), accountId: null, dueDate: null, note: '' };
}
watch(
    () => creating.value?.currency,
    (c, before) => {
        // La cuenta elegida tiene que ser de la moneda del préstamo.
        if (creating.value && before && c !== before && !accountsIn(c).some((a) => a.id === creating.value.accountId)) creating.value.accountId = null;
    }
);
async function create() {
    const c = creating.value;
    if (!c.person.trim()) return toast.add({ severity: 'warn', summary: '¿A quién?', detail: 'Poné el nombre de la persona', life: 2500 });
    if (!c.amount) return toast.add({ severity: 'warn', summary: 'Poné el monto', life: 2500 });
    saving.value = true;
    try {
        await apiService.createLoan({
            direction: c.direction,
            person: c.person.trim(),
            amount: c.amount,
            currency: c.currency,
            date: toDateStr(c.date),
            accountId: c.accountId,
            dueDate: toDateStr(c.dueDate),
            note: c.note
        });
        creating.value = null;
        filter.value = 'open';
        await refresh();
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 4000 });
    } finally {
        saving.value = false;
    }
}

// Devolución o sumar al préstamo.
const entry = ref(null);
function openEntry(l, kind) {
    // La misma cuenta que se usó en el préstamo; si no se usó ninguna, tampoco ahora.
    const accountId = l.accountId && accountsIn(l.currency).some((a) => a.id === l.accountId) ? l.accountId : null;
    entry.value = { loan: l, kind, amount: kind === 'payment' ? l.balance : null, date: new Date(), accountId, note: '' };
}
const entryTitle = computed(() => {
    const e = entry.value;
    if (!e) return '';
    if (e.kind === 'payment') return isLent(e.loan) ? `${e.loan.person} te devolvió` : `Le devolviste a ${e.loan.person}`;
    return isLent(e.loan) ? `Le prestaste más a ${e.loan.person}` : `${e.loan.person} te prestó más`;
});
// Si la plata sale de la cuenta o entra en ella.
const entryAccountLabel = computed(() => {
    const e = entry.value;
    if (!e) return '';
    return isLent(e.loan) === (e.kind === 'payment') ? 'Entró en' : 'Salió de';
});
async function saveEntry() {
    const e = entry.value;
    if (!e.amount) return;
    saving.value = true;
    try {
        await apiService.addLoanEntry(e.loan.id, { kind: e.kind, amount: e.amount, date: toDateStr(e.date), accountId: e.accountId, note: e.note });
        const done = e.kind === 'payment' && e.amount >= e.loan.balance;
        entry.value = null;
        if (done) toast.add({ severity: 'success', summary: isLent(e.loan) ? `${e.loan.person} te devolvió todo` : `Le devolviste todo a ${e.loan.person}`, life: 3000 });
        await refresh();
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 4000 });
    } finally {
        saving.value = false;
    }
}
function removeEntry(l, e) {
    confirm.require({
        header: 'Borrar movimiento',
        message: e.accountName ? `¿Borrarlo? También se deshace el movimiento en ${e.accountName}.` : '¿Borrar este movimiento del préstamo?',
        icon: 'pi pi-trash',
        acceptProps: { label: 'Borrar', severity: 'danger' },
        rejectProps: { label: 'Cancelar', severity: 'secondary', outlined: true },
        accept: async () => {
            try {
                await apiService.deleteLoanEntry(l.id, e.id);
                await refresh();
            } catch (err) {
                toast.add({ severity: 'error', summary: err.message, life: 4000 });
            }
        }
    });
}
const entryLabel = (l, e) => {
    if (e.kind === 'payment') return isLent(l) ? 'Te devolvió' : 'Devolviste';
    return isLent(l) ? 'Le prestaste' : 'Te prestó';
};
const expanded = ref(null);

// Edición: nombre, fecha de devolución y nota.
const editing = ref(null);
function openEdit(l) {
    editing.value = { id: l.id, person: l.person, dueDate: fromDateStr(l.dueDate), note: l.note ?? '', loan: l };
}
async function saveEdit() {
    const d = editing.value;
    if (!d.person.trim()) return;
    saving.value = true;
    try {
        await apiService.updateLoan(d.id, { person: d.person.trim(), dueDate: toDateStr(d.dueDate), note: d.note });
        editing.value = null;
        await refresh();
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 4000 });
    } finally {
        saving.value = false;
    }
}
function removeLoan() {
    const d = editing.value;
    const moved = d.loan.entries.some((e) => e.accountName);
    confirm.require({
        header: 'Borrar préstamo',
        message: `¿Borrar el préstamo con ${d.loan.person}?${moved ? ' También se deshacen sus movimientos en las cuentas.' : ''}`,
        icon: 'pi pi-trash',
        acceptProps: { label: 'Borrar', severity: 'danger' },
        rejectProps: { label: 'Cancelar', severity: 'secondary', outlined: true },
        accept: async () => {
            await apiService.deleteLoan(d.id);
            editing.value = null;
            await refresh();
        }
    });
}
</script>

<template>
    <div class="flex flex-col gap-4">
        <div class="page-bar">
            <SelectButton v-if="data?.items.length" v-model="filter" :options="FILTERS" optionLabel="label" optionValue="value" :allowEmpty="false" size="small" class="loan-filter" />
            <p v-else class="text-muted-color m-0 hidden sm:block">Llevá la cuenta de la plata que prestás y de la que te prestan.</p>
            <div class="page-actions"><Button label="Nuevo" icon="pi pi-plus" @click="openNew()" /></div>
        </div>
        <Message v-if="error" severity="error">{{ error }}</Message>

        <div v-if="!data && !error" class="grid grid-cols-1 md:grid-cols-2 gap-4"><Skeleton v-for="i in 2" :key="i" height="10rem" /></div>

        <Card v-else-if="data && !data.items.length">
            <template #content>
                <div class="text-center py-6 flex flex-col items-center gap-3">
                    <Spot name="wallet" />
                    <div class="font-semibold">No tenés préstamos</div>
                    <p class="text-muted-color m-0 max-w-md">
                        Anotá la plata que le prestaste a alguien o la que te prestaron, y andá registrando lo que se devuelve. Si sale o entra de una cuenta, se mueve su saldo pero no cuenta como gasto ni ingreso.
                    </p>
                    <div class="flex flex-wrap justify-center gap-2">
                        <Button label="Presté plata" icon="pi pi-arrow-up-right" @click="openNew('lent')" />
                        <Button label="Me prestaron" icon="pi pi-arrow-down-left" severity="secondary" outlined @click="openNew('borrowed')" />
                    </div>
                </div>
            </template>
        </Card>

        <template v-else-if="data">
            <div class="grid grid-cols-2 gap-3 md:gap-4">
                <Card class="loan-total">
                    <template #content>
                        <div class="flex items-center gap-2 text-muted-color text-sm"><i class="pi pi-arrow-down-left text-green-600 dark:text-green-400" />Te deben</div>
                        <div v-if="data.totals.owedToMe.length" class="flex flex-col mt-1">
                            <span v-for="t in data.totals.owedToMe" :key="t.currency" class="amount text-xl font-semibold text-green-600 dark:text-green-400">{{ money(t.amount, t.currency) }}</span>
                        </div>
                        <div v-else class="amount text-xl font-semibold text-muted-color mt-1">—</div>
                    </template>
                </Card>
                <Card class="loan-total">
                    <template #content>
                        <div class="flex items-center gap-2 text-muted-color text-sm"><i class="pi pi-arrow-up-right text-orange-500" />Debés</div>
                        <div v-if="data.totals.iOwe.length" class="flex flex-col mt-1">
                            <span v-for="t in data.totals.iOwe" :key="t.currency" class="amount text-xl font-semibold text-orange-500">{{ money(t.amount, t.currency) }}</span>
                        </div>
                        <div v-else class="amount text-xl font-semibold text-muted-color mt-1">—</div>
                    </template>
                </Card>
            </div>

            <p v-if="!shown.length" class="text-muted-color text-center m-0 py-6">{{ filter === 'open' ? 'No hay nada pendiente.' : 'Todavía no hay préstamos saldados.' }}</p>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-4 stagger">
                <Card v-for="l in shown" :key="l.id" class="loan" :class="{ 'opacity-80': l.settled }">
                    <template #content>
                        <div class="flex flex-col gap-3">
                            <div class="flex items-start gap-3">
                                <span class="flex items-center justify-center w-10 h-10 rounded-full shrink-0 text-white font-semibold" :style="{ background: tone(l) }">{{ initial(l.person) }}</span>
                                <div class="flex-1 min-w-0">
                                    <div class="font-semibold text-lg truncate">{{ l.person }}</div>
                                    <div class="text-sm text-muted-color truncate">{{ subtitle(l) }}</div>
                                </div>
                                <Button icon="pi pi-pencil" text rounded severity="secondary" aria-label="Editar préstamo" @click="openEdit(l)" />
                            </div>

                            <div>
                                <div class="flex items-baseline justify-between gap-2 mb-1">
                                    <span class="amount text-xl font-semibold" :style="{ color: l.settled ? undefined : tone(l) }">
                                        {{ l.settled ? money(l.lent, l.currency) : money(l.balance, l.currency) }}
                                    </span>
                                    <span v-if="!l.settled" class="amount text-sm text-muted-color">{{ l.paid ? `falta de ${money(l.lent, l.currency)}` : isLent(l) ? 'te debe' : 'le debés' }}</span>
                                </div>
                                <ProgressBar v-if="l.paid && !l.settled" :value="l.progress" :showValue="false" style="height: 0.5rem" :pt="{ value: { style: { background: tone(l) } } }" />
                                <div class="flex flex-wrap justify-between gap-x-3 text-sm mt-1">
                                    <span v-if="dueText(l)" :class="dueText(l).cls"><i :class="dueText(l).icon" class="text-xs mr-1" />{{ dueText(l).text }}</span>
                                    <span v-if="l.paid && !l.settled" class="text-muted-color">{{ isLent(l) ? 'Te devolvió' : 'Devolviste' }} {{ money(l.paid, l.currency) }}</span>
                                </div>
                                <p v-if="l.note" class="text-sm text-muted-color m-0 mt-1 whitespace-pre-line">{{ l.note }}</p>
                            </div>

                            <div class="flex flex-wrap items-center gap-2">
                                <Button v-if="!l.settled" :label="isLent(l) ? 'Me devolvió' : 'Devolví'" icon="pi pi-check" size="small" @click="openEntry(l, 'payment')" />
                                <Button :label="isLent(l) ? 'Presté más' : 'Me prestó más'" icon="pi pi-plus" size="small" severity="secondary" outlined @click="openEntry(l, 'principal')" />
                                <Button
                                    :label="expanded === l.id ? 'Ocultar' : `Historial (${l.entries.length})`"
                                    size="small"
                                    text
                                    severity="secondary"
                                    class="ml-auto"
                                    :aria-expanded="expanded === l.id"
                                    @click="expanded = expanded === l.id ? null : l.id"
                                />
                            </div>
                            <div v-if="expanded === l.id" class="flex flex-col text-sm border-t border-surface pt-2">
                                <div v-for="e in l.entries" :key="e.id" class="flex items-center gap-2 py-1">
                                    <span class="text-muted-color w-16 shrink-0">{{ shortDate(e.date) }}</span>
                                    <span class="flex-1 min-w-0 truncate">
                                        {{ entryLabel(l, e) }}<span v-if="e.accountName" class="text-muted-color"> · {{ e.accountName }}</span><span v-if="e.note" class="text-muted-color"> · {{ e.note }}</span>
                                    </span>
                                    <span class="amount" :class="e.kind === 'payment' ? 'text-green-600 dark:text-green-400' : ''">{{ e.kind === 'payment' ? '−' : '+' }}{{ money(e.amount, l.currency) }}</span>
                                    <Button icon="pi pi-times" text rounded size="small" severity="secondary" aria-label="Borrar movimiento" @click="removeEntry(l, e)" />
                                </div>
                            </div>
                        </div>
                    </template>
                </Card>
            </div>
        </template>
    </div>

    <!-- Nuevo préstamo -->
    <Dialog :visible="Boolean(creating)" modal header="Nuevo préstamo" class="w-full max-w-md" :breakpoints="{ '575px': '100vw' }" @update:visible="(v) => !v && (creating = null)">
        <form v-if="creating" class="flex flex-col gap-4" @submit.prevent="create">
            <SelectButton v-model="creating.direction" :options="DIRECTIONS" optionLabel="label" optionValue="value" :allowEmpty="false" fluid aria-label="Tipo de préstamo" />
            <div class="flex flex-col gap-2">
                <label for="l-person">{{ creating.direction === 'lent' ? '¿A quién?' : '¿Quién?' }}</label>
                <InputText id="l-person" v-model="creating.person" placeholder="Ej: Juan" maxlength="100" list="l-people" autocomplete="off" fluid />
                <datalist id="l-people"><option v-for="p in people" :key="p" :value="p" /></datalist>
            </div>
            <div class="grid grid-cols-3 gap-3">
                <div class="col-span-2 flex flex-col gap-2">
                    <label for="l-amount">Monto</label>
                    <InputNumber inputId="l-amount" v-model="creating.amount" mode="decimal" locale="es-AR" :maxFractionDigits="2" :min="0" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="l-cur">Moneda</label>
                    <Select inputId="l-cur" v-model="creating.currency" :options="CURRENCIES" fluid />
                </div>
            </div>
            <div class="grid grid-cols-2 gap-3">
                <div class="flex flex-col gap-2">
                    <label for="l-date">Fecha</label>
                    <DatePicker inputId="l-date" v-model="creating.date" dateFormat="dd/mm/yy" fluid />
                </div>
                <div class="flex flex-col gap-2">
                    <label for="l-due">Devolución (opcional)</label>
                    <DatePicker inputId="l-due" v-model="creating.dueDate" dateFormat="dd/mm/yy" showButtonBar fluid />
                </div>
            </div>
            <div class="flex flex-col gap-2">
                <label for="l-acc">{{ creating.direction === 'lent' ? 'Salió de' : 'Entró en' }}</label>
                <Select inputId="l-acc" v-model="creating.accountId" :options="accountOptions(creating.currency)" optionLabel="name" optionValue="id" fluid />
                <small class="text-muted-color">{{ creating.accountId ? `Mueve el saldo de la cuenta, pero no cuenta como ${creating.direction === 'lent' ? 'gasto' : 'ingreso'}.` : 'No mueve el saldo de ninguna cuenta.' }}</small>
            </div>
            <div class="flex flex-col gap-2">
                <label for="l-note">Nota (opcional)</label>
                <Textarea id="l-note" v-model="creating.note" rows="2" autoResize fluid />
            </div>
            <div class="flex justify-end gap-2">
                <Button label="Cancelar" severity="secondary" outlined @click="creating = null" />
                <Button type="submit" label="Guardar" icon="pi pi-check" :loading="saving" />
            </div>
        </form>
    </Dialog>

    <!-- Devolución o más plata -->
    <Dialog :visible="Boolean(entry)" modal :header="entryTitle" class="w-full max-w-sm" :breakpoints="{ '575px': '100vw' }" @update:visible="(v) => !v && (entry = null)">
        <form v-if="entry" class="flex flex-col gap-4" @submit.prevent="saveEntry">
            <div class="flex flex-col gap-2">
                <label for="e-amount">Monto ({{ entry.loan.currency }})</label>
                <InputNumber inputId="e-amount" v-model="entry.amount" mode="decimal" locale="es-AR" :maxFractionDigits="2" :min="0" :max="entry.kind === 'payment' ? entry.loan.balance : undefined" fluid autofocus />
                <small v-if="entry.kind === 'payment'" class="text-muted-color">
                    Falta <b class="amount">{{ money(entry.loan.balance, entry.loan.currency) }}</b>
                    <Button v-if="entry.amount !== entry.loan.balance" label="Todo" link size="small" class="p-0! ml-1" @click="entry.amount = entry.loan.balance" />
                </small>
            </div>
            <div class="flex flex-col gap-2">
                <label for="e-date">Fecha</label>
                <DatePicker inputId="e-date" v-model="entry.date" dateFormat="dd/mm/yy" fluid />
            </div>
            <div class="flex flex-col gap-2">
                <label for="e-acc">{{ entryAccountLabel }}</label>
                <Select inputId="e-acc" v-model="entry.accountId" :options="accountOptions(entry.loan.currency)" optionLabel="name" optionValue="id" fluid />
            </div>
            <div class="flex flex-col gap-2">
                <label for="e-note">Nota (opcional)</label>
                <InputText id="e-note" v-model="entry.note" maxlength="191" fluid />
            </div>
            <div class="flex justify-end gap-2">
                <Button label="Cancelar" severity="secondary" outlined @click="entry = null" />
                <Button type="submit" label="Guardar" icon="pi pi-check" :loading="saving" :disabled="!entry.amount" />
            </div>
        </form>
    </Dialog>

    <!-- Editar -->
    <Dialog :visible="Boolean(editing)" modal header="Editar préstamo" class="w-full max-w-sm" :breakpoints="{ '575px': '100vw' }" @update:visible="(v) => !v && (editing = null)">
        <form v-if="editing" class="flex flex-col gap-4" @submit.prevent="saveEdit">
            <div class="flex flex-col gap-2">
                <label for="ed-person">Persona</label>
                <InputText id="ed-person" v-model="editing.person" maxlength="100" fluid />
            </div>
            <div class="flex flex-col gap-2">
                <label for="ed-due">Fecha de devolución</label>
                <DatePicker inputId="ed-due" v-model="editing.dueDate" dateFormat="dd/mm/yy" showButtonBar fluid />
            </div>
            <div class="flex flex-col gap-2">
                <label for="ed-note">Nota</label>
                <Textarea id="ed-note" v-model="editing.note" rows="2" autoResize fluid />
            </div>
            <div class="flex gap-2">
                <Button icon="pi pi-trash" severity="danger" text aria-label="Borrar préstamo" @click="removeLoan" />
                <Button label="Cancelar" severity="secondary" outlined class="ml-auto" @click="editing = null" />
                <Button type="submit" label="Guardar" :loading="saving" />
            </div>
        </form>
    </Dialog>
</template>

<style scoped>
.loan-total :deep(.p-card-body) {
    padding: 1rem;
}
@media (max-width: 640px) {
    .loan-filter {
        flex: 1;
    }
}
</style>
