<script setup>
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

const route = useRoute();
const router = useRouter();
const { setAuth } = useAuthStore();
const email = ref('');
const password = ref('');
const error = ref(null);
const loading = ref(false);

// Si el registro está abierto (o con código) se muestra el link para crear una cuenta.
const canRegister = ref(false);
onMounted(async () => {
    const config = await apiService.getAuthConfig().catch(() => null);
    canRegister.value = Boolean(config && config.registration !== 'closed');
});

async function submit() {
    error.value = null;
    loading.value = true;
    try {
        const { token, user } = await apiService.login(email.value, password.value);
        setAuth(token, user);
        // Solo rutas internas.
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
                    <span>Finanzas</span>
                </div>
            </template>
            <template #content>
                <form class="flex flex-col gap-4" @submit.prevent="submit">
                    <div class="flex flex-col gap-2">
                        <label for="email">Email</label>
                        <InputText id="email" v-model="email" type="email" autocomplete="username" required autofocus />
                    </div>
                    <div class="flex flex-col gap-2">
                        <label for="password">Contraseña</label>
                        <Password inputId="password" v-model="password" :feedback="false" toggleMask fluid autocomplete="current-password" required />
                    </div>
                    <Message v-if="error" severity="error" size="small">{{ error }}</Message>
                    <Button type="submit" label="Entrar" :loading="loading" />
                </form>
                <p v-if="canRegister" class="text-center text-sm text-muted-color mt-5 mb-0">
                    ¿No tenés cuenta? <router-link :to="{ name: 'register', query: route.query }" class="font-semibold">Creá una</router-link>
                </p>
            </template>
        </Card>
    </div>
</template>
