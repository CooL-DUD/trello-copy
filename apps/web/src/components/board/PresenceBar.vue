<script setup lang="ts">
import { useRealtimeStore } from '@/stores/realtime';
import { initials } from './format';

const realtime = useRealtimeStore();
</script>

<template>
  <div v-if="realtime.presence.length" class="presence" aria-label="People on this board">
    <span class="muted small">On the board:</span>
    <span v-for="u in realtime.presence" :key="u.id" class="avatar avatar--sm" :title="u.name">{{
      initials(u.name)
    }}</span>
    <span class="sr-only">{{ realtime.presence.map((u) => u.name).join(', ') }}</span>
  </div>
</template>
