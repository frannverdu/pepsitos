<script setup>
import { apiService } from '@/service/api';
import { useAuthStore } from '@/service/authStore';
import { ref } from 'vue';
import { useRouter } from 'vue-router';

const router = useRouter();
const { setAuth } = useAuthStore();
const email = ref('');
const password = ref('');
const error = ref(null);
const loading = ref(false);

async function submit() {
    error.value = null;
    loading.value = true;
    try {
        const { token, user } = await apiService.login(email.value, password.value);
        setAuth(token, user);
        router.push('/');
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
            </template>
        </Card>
    </div>
</template>
