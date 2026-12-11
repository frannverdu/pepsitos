<script setup>
import Spot from '@/components/art/Spot.vue';
import AccountFormDialog from '@/components/AccountFormDialog.vue';
import { useCatalog } from '@/service/catalog';
import { accountType, money } from '@/utils/format';
import { computed, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();
const { catalog } = useCatalog();
const dialog = ref(Boolean(route.query.nueva));
const editing = ref(null);

const totals = computed(() => {
    const out = {};
    for (const a of catalog.accounts) if (!a.archived) out[a.currency] = (out[a.currency] ?? 0) + a.balance;
    return out;
});

function open(account) {
    editing.value = account;
    dialog.value = true;
}
</script>

<template>
    <div class="flex flex-col gap-4">
        <div class="page-bar">
            <div class="stat-row">
                <span v-for="(v, cur) in totals" :key="cur" class="stat-pill"><small>Total en {{ cur }}</small><b>{{ money(v, cur) }}</b></span>
            </div>
            <div class="page-actions"><Button label="Agregar cuenta" icon="pi pi-plus" aria-label="Agregar cuenta" @click="open(null)" /></div>
        </div>

        <Card :pt="{ body: { class: 'p-0!' } }" class="overflow-hidden">
            <template #content>
                <DataTable :value="catalog.accounts" dataKey="id" rowHover class="cursor-pointer" :rowClass="(a) => (a.archived ? 'opacity-50' : '')" @row-click="router.push({ path: '/movimientos', query: { cuenta: $event.data.id } })">
                    <template #empty><div class="text-center text-muted-color py-6 flex flex-col items-center gap-2"><Spot name="wallet" />Todavía no cargaste cuentas.</div></template>
                    <Column header="Cuenta">
                        <template #body="{ data }">
                            <div class="flex items-center gap-3">
                                <span class="w-9 h-9 rounded-full flex items-center justify-center text-white" :style="{ background: data.color ?? 'var(--p-primary-color)' }">
                                    <i :class="accountType(data.type).icon" />
                                </span>
                                <div class="flex flex-col">
                                    <span class="font-semibold">{{ data.name }}</span>
                                    <small class="text-muted-color">{{ accountType(data.type).label }} · {{ data.currency }}<span v-if="data.archived"> · archivada</span></small>
                                </div>
                            </div>
                        </template>
                    </Column>
                    <Column header="Saldo" headerClass="text-right" bodyClass="text-right" :pt="{ columnHeaderContent: { class: 'justify-end' } }">
                        <template #body="{ data }">
                            <span class="amount font-semibold" :class="{ 'text-red-500': data.balance < 0 }">{{ money(data.balance, data.currency) }}</span>
                        </template>
                    </Column>
                    <Column headerClass="w-12">
                        <template #body="{ data }">
                            <Button icon="pi pi-pencil" text rounded severity="secondary" :aria-label="`Editar ${data.name}`" @click.stop="open(data)" />
                        </template>
                    </Column>
                </DataTable>
            </template>
        </Card>

        <AccountFormDialog v-model:visible="dialog" :account="editing" />
    </div>
</template>
