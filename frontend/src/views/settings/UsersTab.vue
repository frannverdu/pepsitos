<script setup>
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { CURRENCIES } from '@/utils/format';
import { useConfirm } from 'primevue/useconfirm';
import { useToast } from 'primevue/usetoast';
import { onMounted, ref } from 'vue';

// Usuarios (solo administradores). Cada usuario tiene sus propias cuentas,
// tarjetas, categorías y movimientos; no ve los de los demás.
const toast = useToast();
const confirm = useConfirm();
const { user } = useAuthStore();

const users = ref([]);
const dialog = ref(null);
const saving = ref(false);

async function load() {
    users.value = await apiService.getUsers();
}
onMounted(load);

function openNew() {
    dialog.value = { email: '', name: '', password: '', baseCurrency: 'ARS', isAdmin: false };
}
function openEdit(u) {
    dialog.value = { id: u.id, email: u.email, name: u.name, password: '', baseCurrency: u.baseCurrency, isAdmin: u.isAdmin };
}
async function save() {
    const d = dialog.value;
    saving.value = true;
    try {
        const body = { email: d.email, name: d.name, baseCurrency: d.baseCurrency, isAdmin: d.isAdmin };
        if (d.password) body.password = d.password;
        if (d.id) await apiService.updateUser(d.id, body);
        else await apiService.createUser(body);
        toast.add({ severity: 'success', summary: d.id ? 'Usuario actualizado' : 'Usuario creado', detail: d.id ? undefined : 'Ya puede entrar con su email y contraseña.', life: 3000 });
        dialog.value = null;
        await load();
    } catch (err) {
        toast.add({ severity: 'error', summary: err.message, life: 3000 });
    } finally {
        saving.value = false;
    }
}
function remove(u) {
    confirm.require({
        header: 'Borrar usuario',
        message: `¿Borrar a ${u.name} (${u.email}) con todos sus datos? Tiene ${u.transactions} movimientos. No se puede deshacer.`,
        icon: 'pi pi-exclamation-triangle',
        acceptProps: { label: 'Borrar todo', severity: 'danger' },
        rejectProps: { label: 'Cancelar', severity: 'secondary', outlined: true },
        accept: async () => {
            await apiService.deleteUser(u.id);
            await load();
        }
    });
}
</script>

<template>
    <div class="flex flex-col gap-4">
        <div class="flex flex-wrap items-center gap-3">
            <p class="text-muted-color m-0 flex-1 min-w-60">Cada usuario lleva sus propios gastos: no ve las cuentas ni los movimientos de los demás.</p>
            <Button label="Nuevo usuario" icon="pi pi-user-plus" @click="openNew" />
        </div>
        <div class="flex flex-col gap-2">
            <div v-for="u in users" :key="u.id" class="flex items-center gap-3 p-3 border border-surface rounded-lg">
                <Avatar :label="(u.name || u.email)[0].toUpperCase()" shape="circle" />
                <div class="flex-1 min-w-0">
                    <div class="font-medium flex items-center gap-2">
                        <span class="truncate">{{ u.name }}</span>
                        <Tag v-if="u.isAdmin" value="Admin" severity="info" />
                        <Tag v-if="u.id === user.id" value="Vos" severity="secondary" />
                    </div>
                    <div class="text-sm text-muted-color truncate">{{ u.email }} · {{ u.transactions }} movimientos</div>
                </div>
                <Button icon="pi pi-pencil" text rounded severity="secondary" aria-label="Editar" @click="openEdit(u)" />
                <Button v-if="u.id !== user.id" icon="pi pi-trash" text rounded severity="danger" aria-label="Borrar" @click="remove(u)" />
            </div>
        </div>
    </div>

    <Dialog :visible="Boolean(dialog)" modal :header="dialog?.id ? 'Editar usuario' : 'Nuevo usuario'" class="w-full max-w-sm" :breakpoints="{ '575px': '100vw' }" @update:visible="(v) => !v && (dialog = null)">
        <form v-if="dialog" class="flex flex-col gap-4" @submit.prevent="save">
            <div class="flex flex-col gap-2">
                <label for="u-name">Nombre</label>
                <InputText id="u-name" v-model="dialog.name" fluid autofocus />
            </div>
            <div class="flex flex-col gap-2">
                <label for="u-email">Email</label>
                <InputText id="u-email" v-model="dialog.email" type="email" required fluid />
            </div>
            <div class="flex flex-col gap-2">
                <label for="u-pass">{{ dialog.id ? 'Nueva contraseña (opcional)' : 'Contraseña' }}</label>
                <Password inputId="u-pass" v-model="dialog.password" :feedback="false" toggleMask :required="!dialog.id" fluid />
                <small class="text-muted-color">Mínimo 6 caracteres. Después la puede cambiar desde Ajustes.</small>
            </div>
            <div class="flex flex-col gap-2">
                <label for="u-cur">Moneda principal</label>
                <Select inputId="u-cur" v-model="dialog.baseCurrency" :options="CURRENCIES" fluid />
            </div>
            <div v-if="dialog.id !== user.id" class="flex items-center gap-2">
                <Checkbox inputId="u-admin" v-model="dialog.isAdmin" binary />
                <label for="u-admin">Administrador (puede crear y borrar usuarios)</label>
            </div>
            <div class="flex justify-end gap-2">
                <Button label="Cancelar" severity="secondary" outlined @click="dialog = null" />
                <Button type="submit" label="Guardar" icon="pi pi-check" :loading="saving" />
            </div>
        </form>
    </Dialog>
</template>
