<script setup lang="ts">
defineProps<{ title: string; subtitle?: string }>();
</script>

<template>
  <main class="auth-page">
    <section class="auth-card" :aria-label="title">
      <div class="brand brand--center" aria-hidden="true">
        <span class="brand__logo">▦</span>
        <span class="brand__name">Trello Copy</span>
      </div>
      <h1 class="auth-card__title">{{ title }}</h1>
      <p v-if="subtitle" class="auth-card__subtitle">{{ subtitle }}</p>
      <slot />
    </section>
  </main>
</template>
