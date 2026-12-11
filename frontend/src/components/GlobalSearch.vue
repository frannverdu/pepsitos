<script setup>
import CatDot from '@/components/CatDot.vue';
import TxAmount from '@/components/TxAmount.vue';
import { apiService } from '@/service/api';
import { emojiOf, useCatalog } from '@/service/catalog';
import { accountType, shortDate } from '@/utils/format';
import { computed, nextTick, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

// Buscador de toda la app (lupa del encabezado, Ctrl+K o "/"): pantallas,
// cuentas, tarjetas, categorías y movimientos de todos los meses.
const props = defineProps({
    // Pantallas del menú: [{ label, icon, to }].
    pages: { type: Array, default: () => [] }
});
const visible = defineModel('visible', { type: Boolean, default: false });
const emit = defineEmits(['open-tx', 'add']);

const router = useRouter();
const { catalog } = useCatalog();
const q = ref('');
const txs = ref([]);
const searching = ref(false);
const active = ref(0);
const input = ref();

// Sin quitar tildes ni mayúsculas: "credito" encuentra "Crédito".
const norm = (s) => (s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const matches = (s) => norm(s).includes(norm(q.value.trim()));

const ACTIONS = [
    { label: 'Cargar un gasto', icon: 'pi pi-plus', run: () => emit('add', 'expense') },
    { label: 'Cargar un ingreso', icon: 'pi pi-arrow-down-left', run: () => emit('add', 'income') }
];

const sections = computed(() => {
    const term = q.value.trim();
    const go = (to) => () => router.push(to);
    if (!term) {
        return [
            { title: 'Acciones', items: ACTIONS.map((a) => ({ ...a, key: a.label })) },
            { title: 'Ir a', items: props.pages.map((p) => ({ key: p.to, label: p.label, icon: p.icon, run: go(p.to) })) }
        ];
    }
    const out = [];
    const pages = props.pages.filter((p) => matches(p.label)).map((p) => ({ key: p.to, label: p.label, icon: p.icon, run: go(p.to) }));
    if (pages.length) out.push({ title: 'Pantallas', items: pages });
    const accounts = catalog.accounts
        .filter((a) => matches(a.name))
        .map((a) => ({ key: `a${a.id}`, label: a.name, sub: a.currency, icon: accountType(a.type).icon, run: go({ path: '/movimientos', query: { cuenta: a.id } }) }));
    const cards = catalog.cards
        .filter((c) => matches(c.name))
        .map((c) => ({ key: `c${c.id}`, label: c.name, sub: 'Tarjeta', icon: 'pi pi-credit-card', run: go(`/tarjetas/${c.id}`) }));
    if (accounts.length || cards.length) out.push({ title: 'Cuentas y tarjetas', items: [...accounts, ...cards].slice(0, 6) });
    const cats = catalog.categories
        .filter((c) => !c.archived && (matches(c.name) || matches(c.parentName)))
        .slice(0, 6)
        .map((c) => ({
            key: `k${c.id}`,
            label: c.parentName ? `${c.parentName} › ${c.name}` : c.name,
            cat: c,
            run: go({ path: '/movimientos', query: { categoria: c.id } })
        }));
    if (cats.length) out.push({ title: 'Categorías', items: cats });
    if (txs.value.length) {
        out.push({
            title: 'Movimientos',
            items: [
                ...txs.value.slice(0, 8).map((t) => ({ key: `t${t.id}`, tx: t, run: () => emit('open-tx', t) })),
                { key: 'all', label: `Ver todos los movimientos con "${term}"`, icon: 'pi pi-list', run: go({ path: '/movimientos', query: { q: term, todos: '1' } }) }
            ]
        });
    }
    return out;
});
const flat = computed(() => sections.value.flatMap((s) => s.items));

// Movimientos: se buscan en el servidor, un ratito después de dejar de escribir.
let timer;
let seq = 0;
watch(q, (v) => {
    active.value = 0;
    clearTimeout(timer);
    const term = v.trim();
    if (term.length < 2) {
        txs.value = [];
        return;
    }
    timer = setTimeout(async () => {
        const mine = ++seq;
        searching.value = true;
        try {
            const rows = await apiService.getTransactions({ q: term });
            if (mine === seq) txs.value = rows;
        } catch {
            if (mine === seq) txs.value = [];
        } finally {
            if (mine === seq) searching.value = false;
        }
    }, 250);
});

function choose(item) {
    if (!item) return;
    visible.value = false;
    item.run();
}
function onKey(e) {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = flat.value.length;
        if (!n) return;
        active.value = (active.value + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
        nextTick(() => document.querySelector('.gs-item.on')?.scrollIntoView({ block: 'nearest' }));
    } else if (e.key === 'Enter') {
        e.preventDefault();
        choose(flat.value[active.value]);
    }
}
const indexOf = (item) => flat.value.indexOf(item);

// Al abrir (también si se monta ya abierto, como los diálogos que se cargan al usarlos).
watch(visible, (v) => {
    if (!v) return;
    q.value = '';
    txs.value = [];
    active.value = 0;
    nextTick(() => input.value?.$el?.focus?.() ?? input.value?.focus?.());
}, { immediate: true });
</script>

<template>
    <Dialog
        v-model:visible="visible"
        modal
        :showHeader="false"
        dismissableMask
        position="top"
        class="gs-dialog w-full max-w-xl"
        :breakpoints="{ '640px': '100vw' }"
        :pt="{ content: { class: 'p-0!' } }"
    >
        <div class="gs-input-wrap">
            <i class="pi" :class="searching ? 'pi-spin pi-spinner' : 'pi-search'" />
            <input ref="input" v-model="q" type="search" class="gs-input" placeholder="Buscar movimientos, cuentas, categorías…" aria-label="Buscar" @keydown="onKey" />
            <button type="button" class="gs-close" aria-label="Cerrar" @click="visible = false">Esc</button>
        </div>
        <div class="gs-results">
            <div v-for="s in sections" :key="s.title" class="gs-section">
                <div class="gs-title">{{ s.title }}</div>
                <button
                    v-for="item in s.items"
                    :key="item.key"
                    type="button"
                    class="gs-item"
                    :class="{ on: indexOf(item) === active }"
                    @mouseenter="active = indexOf(item)"
                    @click="choose(item)"
                >
                    <template v-if="item.tx">
                        <CatDot :color="item.tx.categoryColor" :emoji="item.tx.categoryEmoji ?? emojiOf(item.tx.categoryId)" size="md" />
                        <span class="flex-1 min-w-0">
                            <span class="block truncate font-medium">{{ item.tx.description || item.tx.categoryName || 'Movimiento' }}</span>
                            <small class="text-muted-color">{{ shortDate(item.tx.date) }} · {{ item.tx.cardName ?? item.tx.accountName }}</small>
                        </span>
                        <TxAmount :tx="item.tx" class="text-sm shrink-0" />
                    </template>
                    <template v-else>
                        <CatDot v-if="item.cat" :color="item.cat.color" :emoji="emojiOf(item.cat.id)" size="md" />
                        <span v-else class="gs-icon"><i :class="item.icon" /></span>
                        <span class="flex-1 min-w-0 truncate">{{ item.label }}</span>
                        <small v-if="item.sub" class="text-muted-color">{{ item.sub }}</small>
                        <i class="pi pi-arrow-right gs-go" />
                    </template>
                </button>
            </div>
            <div v-if="q.trim() && !flat.length && !searching" class="text-center text-muted-color py-8 text-sm">No encontramos nada con "{{ q.trim() }}"</div>
        </div>
        <div class="gs-foot hidden sm:flex">
            <span><kbd>↑</kbd><kbd>↓</kbd> moverse</span>
            <span><kbd>Enter</kbd> abrir</span>
            <span><kbd>Ctrl</kbd><kbd>K</kbd> buscar desde cualquier lado</span>
        </div>
    </Dialog>
</template>

<style scoped>
.gs-input-wrap {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.9rem 1rem;
    border-bottom: 1px solid var(--p-content-border-color);
}
.gs-input-wrap > .pi {
    color: var(--p-primary-color);
    font-size: 1.1rem;
}
.gs-input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: transparent;
    color: var(--p-text-color);
    font: inherit;
    font-size: 1.05rem;
}
.gs-input::-webkit-search-cancel-button {
    display: none;
}
.gs-close {
    border: 1px solid var(--p-content-border-color);
    border-radius: 0.5rem;
    background: transparent;
    color: var(--p-text-muted-color);
    font-size: 0.75rem;
    padding: 0.2rem 0.45rem;
    cursor: pointer;
}
.gs-results {
    max-height: min(60vh, 28rem);
    overflow-y: auto;
    padding: 0.4rem;
}
.gs-section + .gs-section {
    margin-top: 0.4rem;
}
.gs-title {
    font-size: 0.72rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--p-text-muted-color);
    padding: 0.5rem 0.7rem 0.3rem;
}
.gs-item {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    width: 100%;
    padding: 0.55rem 0.7rem;
    border: 0;
    border-radius: 0.8rem;
    background: transparent;
    color: var(--p-text-color);
    font: inherit;
    text-align: left;
    cursor: pointer;
}
.gs-item.on {
    background: color-mix(in srgb, var(--p-primary-color) 10%, transparent);
}
.gs-icon {
    width: 2rem;
    height: 2rem;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border-radius: 0.7rem;
    background: var(--p-surface-100);
    color: var(--p-primary-color);
}
.app-dark .gs-icon {
    background: var(--p-surface-800);
}
.gs-go {
    font-size: 0.75rem;
    color: var(--p-text-muted-color);
    opacity: 0;
    transition: opacity 0.15s ease;
}
.gs-item.on .gs-go {
    opacity: 1;
}
.gs-foot {
    gap: 1rem;
    padding: 0.6rem 1rem;
    border-top: 1px solid var(--p-content-border-color);
    font-size: 0.75rem;
    color: var(--p-text-muted-color);
}
kbd {
    font: inherit;
    font-size: 0.7rem;
    padding: 0.05rem 0.35rem;
    margin-right: 0.2rem;
    border-radius: 0.35rem;
    border: 1px solid var(--p-content-border-color);
}
</style>
