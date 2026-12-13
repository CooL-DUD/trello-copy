<script setup lang="ts">
import { onMounted } from 'vue';
import { boardApi } from '@/api/board';
import type { Activity } from '@/api/types';
import ErrorState from '@/components/ui/ErrorState.vue';
import LoadingState from '@/components/ui/LoadingState.vue';
import { useAsync } from '@/composables/useAsync';

const props = defineProps<{ projectId: string; taskId: string }>();
const { data, loading, error, run, retry } = useAsync(() =>
  boardApi.activity(props.projectId, props.taskId).then((r) => r.activity),
);
onMounted(run);
defineExpose({ reload: run });

function describe(a: Activity): string {
  const p = a.payload as Record<string, unknown>;
  switch (a.action) {
    case 'task.created':
      return `created the task in ${String(p['column'] ?? 'a column')}`;
    case 'task.moved':
      return `moved it from ${String(p['fromColumn'])} to ${String(p['toColumn'])}`;
    case 'task.updated': {
      const fields = Object.keys((p['changes'] as Record<string, unknown>) ?? {});
      return `changed ${fields.join(', ') || 'the task'}`;
    }
    case 'comment.created':
      return 'commented';
    case 'comment.updated':
      return 'edited a comment';
    case 'comment.deleted':
      return 'deleted a comment';
    default:
      return a.action;
  }
}
</script>

<template>
  <section aria-labelledby="activity-title">
    <h3 id="activity-title" class="section-title">History</h3>
    <LoadingState v-if="loading && !data" />
    <ErrorState v-else-if="error" :message="error" @retry="retry" />
    <p v-else-if="!data?.length" class="muted small">No history yet.</p>
    <ol v-else class="activity">
      <li v-for="a in data" :key="a.id" class="activity__item">
        <strong>{{ a.actor.name }}</strong> {{ describe(a) }}
        <span class="muted small">· {{ new Date(a.createdAt).toLocaleString() }}</span>
      </li>
    </ol>
  </section>
</template>
