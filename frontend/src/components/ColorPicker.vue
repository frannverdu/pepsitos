<script setup>
import { COLORS } from '@/utils/format';

const color = defineModel({ type: String, default: null });
</script>

<template>
    <div class="flex gap-2 flex-wrap">
        <button
            v-for="c in COLORS"
            :key="c"
            type="button"
            class="w-8 h-8 rounded-full border-4 cursor-pointer"
            :class="color === c ? 'border-surface-900 dark:border-surface-0' : 'border-transparent'"
            :style="{ background: c }"
            :aria-label="c"
            @click="color = c"
        />
    </div>
</template>
