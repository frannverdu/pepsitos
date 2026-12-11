<script setup></script>

<template>
    <Toast position="top-center" />
    <!-- "Borrado · Deshacer" -->
    <Toast group="undo" position="bottom-center" class="undo-toast">
        <template #container="{ message }">
            <div class="undo-msg">
                <i class="pi pi-trash" />
                <span class="flex-1">{{ message.summary }}</span>
                <button type="button" class="undo-btn" @click="message.undo()">Deshacer</button>
            </div>
        </template>
    </Toast>
    <ConfirmDialog />
    <router-view />
</template>

<style>
.undo-toast.p-toast {
    width: min(26rem, calc(100vw - 1.5rem));
    bottom: 1.25rem !important;
}
@media (max-width: 1023px) {
    .undo-toast.p-toast {
        /* Arriba de la barra de abajo (PrimeVue pone la posición en línea). */
        bottom: calc(6.5rem + env(safe-area-inset-bottom)) !important;
    }
}
.undo-toast .p-toast-message {
    border: 0;
    background: transparent;
    box-shadow: none;
    margin: 0;
}
.undo-msg {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.8rem 0.9rem 0.8rem 1.1rem;
    border-radius: 1rem;
    background: #1e1b2e;
    color: #fff;
    font-size: 0.92rem;
    box-shadow: 0 12px 30px rgb(15 12 24 / 0.3);
    position: relative;
    overflow: hidden;
}
.undo-msg::after {
    /* Cuenta regresiva: una barrita que se achica. */
    content: '';
    position: absolute;
    left: 0;
    bottom: 0;
    height: 3px;
    width: 100%;
    background: #fbbf24;
    transform-origin: left;
    animation: undo-count 5s linear forwards;
}
.undo-msg .pi-trash {
    color: #c4b5fd;
}
.undo-btn {
    border: 0;
    background: transparent;
    color: #fbbf24;
    font: inherit;
    font-weight: 700;
    padding: 0.35rem 0.6rem;
    border-radius: 0.6rem;
    cursor: pointer;
}
.undo-btn:hover {
    background: rgb(255 255 255 / 0.08);
}
@keyframes undo-count {
    to {
        transform: scaleX(0);
    }
}
</style>
