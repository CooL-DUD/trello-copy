<script setup lang="ts">
import { useRealtimeStore } from '@/stores/realtime';

const realtime = useRealtimeStore();
</script>

<template>
  <span
    class="conn"
    :class="`conn--${realtime.status}`"
    role="status"
    :aria-label="
      realtime.status === 'online' ? 'Live updates connected' : 'Connection lost, reconnecting'
    "
    :title="realtime.status === 'online' ? 'Live' : 'Offline — reconnecting…'"
  >
    <span class="conn__dot" aria-hidden="true" />
    <span class="conn__text">{{
      realtime.status === 'online' ? 'Live' : realtime.status === 'offline' ? 'Offline' : '…'
    }}</span>
  </span>
</template>
