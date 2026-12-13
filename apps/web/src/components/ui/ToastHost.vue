<script setup lang="ts">
import { useToastStore } from '@/stores/toasts';

const toasts = useToastStore();
</script>

<template>
  <div class="toasts" aria-live="polite" aria-relevant="additions">
    <div
      v-for="toast in toasts.toasts"
      :key="toast.id"
      class="toast"
      :class="`toast--${toast.kind}`"
      :role="toast.kind === 'error' ? 'alert' : 'status'"
    >
      <span>{{ toast.message }}</span>
      <button
        v-if="toast.action"
        type="button"
        class="btn btn--link"
        @click="
          toast.action.run();
          toasts.dismiss(toast.id);
        "
      >
        {{ toast.action.label }}
      </button>
      <button
        type="button"
        class="toast__close"
        aria-label="Dismiss notification"
        @click="toasts.dismiss(toast.id)"
      >
        ×
      </button>
    </div>
  </div>
</template>
