<script setup lang="ts">
defineProps<{ message: string; title?: string }>();
defineEmits<{ retry: [] }>();
</script>

<template>
  <div class="state state--error" role="alert">
    <p class="state__title">{{ title ?? 'Something went wrong' }}</p>
    <p class="state__text">{{ message }}</p>
    <button type="button" class="btn btn--secondary" @click="$emit('retry')">Try again</button>
  </div>
</template>
