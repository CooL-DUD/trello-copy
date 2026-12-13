<script setup lang="ts">
import EmptyState from '@/components/ui/EmptyState.vue';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();
</script>

<template>
  <section>
    <h1 class="page__title">Projects</h1>
    <EmptyState
      icon="📋"
      :title="`Hi, ${auth.user?.name ?? ''}!`"
      description="Your projects will appear here."
    />
  </section>
</template>
