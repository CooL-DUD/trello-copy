<script setup lang="ts">
defineProps<{ title: string; description?: string; icon?: string }>();
</script>

<template>
  <div class="state state--empty">
    <span v-if="icon" class="state__icon" aria-hidden="true">{{ icon }}</span>
    <p class="state__title">{{ title }}</p>
    <p v-if="description" class="state__text">{{ description }}</p>
    <slot />
  </div>
</template>
