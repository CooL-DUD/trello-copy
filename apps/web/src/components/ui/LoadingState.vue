<script setup lang="ts">
defineProps<{ label?: string }>();
</script>

<template>
  <div class="state state--loading" role="status" aria-live="polite">
    <span class="spinner" aria-hidden="true" />
    <span>{{ label ?? 'Loading…' }}</span>
  </div>
</template>
