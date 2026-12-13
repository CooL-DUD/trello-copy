<script setup lang="ts">
import { RouterLink } from 'vue-router';
import EmptyState from '@/components/ui/EmptyState.vue';
</script>

<template>
  <main class="auth-page">
    <EmptyState
      icon="🧭"
      title="Page not found"
      description="The page you are looking for does not exist."
    >
      <RouterLink to="/projects" class="btn btn--primary">Go to projects</RouterLink>
    </EmptyState>
  </main>
</template>
