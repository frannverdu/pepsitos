<script setup>
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { CURRENCIES } from '@/utils/format';
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

// Crear una cuenta. Cada usuario tiene sus propias cuentas, tarjetas y gastos;
// arranca con las categorías de siempre ya cargadas.
const route = useRoute();
const router = useRouter();
const { setAuth } = useAuthStore();

const mode = ref(null);
const form = ref({ name: '', email: '', password: '', repeat: '', code: '', baseCurrency: 'ARS' });
const error = ref(null);
const loading = ref(false);

onMounted(async () => {
    const config = await apiService.getAuthConfig().catch(() => ({ registration: 'closed' }));
    mode.value = config.registration;
});

async function submit() {
    error.value = null;
    const f = form.value;
    if (f.password.length < 6) return (error.value = 'La contraseña tiene que tener al menos 6 caracteres');
    if (f.password !== f.repeat) return (error.value = 'Las contraseñas no coinciden');
    loading.value = true;
    try {
        const body = { name: f.name, email: f.email, password: f.password, baseCurrency: f.baseCurrency };
        if (mode.value === 'code') body.code = f.code;
        const { token, user } = await apiService.register(body);
        setAuth(token, user);
        const back = String(route.query.volver ?? '');
        router.push(back.startsWith('/') && !back.startsWith('//') ? back : '/');
    } catch (err) {
        error.value = err.message;
    } finally {
        loading.value = false;
    }
}
</script>

<template>
    <div class="min-h-screen flex items-center justify-center p-4">
        <Card class="w-full max-w-sm">
            <template #title>
                <div class="flex flex-col items-center gap-3 py-2">
                    <img src="/icon.svg" alt="" width="56" height="56" />
                    <span>Crear cuenta</span>
                </div>
            </template>
            <template #content>
                <Skeleton v-if="mode === null" height="16rem" />
                <div v-else-if="mode === 'closed'" class="flex flex-col gap-4 text-center">
                    <p class="m-0 text-muted-color">Por ahora no se pueden crear cuentas nuevas. Pedile una al administrador.</p>
                    <router-link :to="{ name: 'login' }" class="font-semibold">Volver a entrar</router-link>
                </div>
                <form v-else class="flex flex-col gap-4" @submit.prevent="submit">
                    <div class="flex flex-col gap-2">
                        <label for="r-name">Nombre</label>
                        <InputText id="r-name" v-model="form.name" autocomplete="name" required autofocus />
                    </div>
                    <div class="flex flex-col gap-2">
                        <label for="r-email">Email</label>
                        <InputText id="r-email" v-model="form.email" type="email" autocomplete="username" required />
                    </div>
                    <div class="flex flex-col gap-2">
                        <label for="r-password">Contraseña</label>
                        <Password inputId="r-password" v-model="form.password" :feedback="false" toggleMask fluid autocomplete="new-password" required />
                        <small class="text-muted-color">Al menos 6 caracteres.</small>
                    </div>
                    <div class="flex flex-col gap-2">
                        <label for="r-repeat">Repetir contraseña</label>
                        <Password inputId="r-repeat" v-model="form.repeat" :feedback="false" toggleMask fluid autocomplete="new-password" required />
                    </div>
                    <div class="flex flex-col gap-2">
                        <label for="r-currency">Moneda principal</label>
                        <Select inputId="r-currency" v-model="form.baseCurrency" :options="CURRENCIES" fluid />
                        <small class="text-muted-color">En la que se suman los totales. Podés cargar gastos en cualquier moneda.</small>
                    </div>
                    <div v-if="mode === 'code'" class="flex flex-col gap-2">
                        <label for="r-code">Código de invitación</label>
                        <InputText id="r-code" v-model="form.code" required autocomplete="off" />
                    </div>
                    <Message v-if="error" severity="error" size="small">{{ error }}</Message>
                    <Button type="submit" label="Crear cuenta" :loading="loading" />
                    <p class="text-center text-sm text-muted-color m-0">
                        ¿Ya tenés cuenta? <router-link :to="{ name: 'login', query: route.query }" class="font-semibold">Entrá</router-link>
                    </p>
                </form>
            </template>
        </Card>
    </div>
</template>
