<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import type { TaskSummary } from '@/api/types';
import { useBoardStore } from '@/stores/board';
import { formatDue, initials, PRIORITY_LABEL } from './format';

const props = defineProps<{ task: TaskSummary; projectId: string }>();
const board = useBoardStore();
const labels = computed(() =>
  props.task.labelIds.map((id) => board.labelById.get(id)).filter((l) => l !== undefined),
);
const description = computed(() => {
  const parts = [props.task.title, `priority ${PRIORITY_LABEL[props.task.priority]}`];
  if (props.task.dueDate)
    parts.push(`due ${formatDue(props.task.dueDate)}${props.task.isOverdue ? ', overdue' : ''}`);
  if (props.task.assignee) parts.push(`assigned to ${props.task.assignee.name}`);
  return parts.join(', ');
});
</script>

<template>
  <RouterLink
    :to="{ name: 'task', params: { projectId, taskId: task.id } }"
    class="task-card"
    :class="{ 'task-card--overdue': task.isOverdue, 'task-card--done': task.completedAt }"
    :data-task-id="task.id"
    :aria-label="description"
  >
    <div v-if="labels.length" class="task-card__labels">
      <span
        v-for="label in labels"
        :key="label!.id"
        class="label-chip"
        :style="{ background: label!.color }"
      >
        {{ label!.name }}
      </span>
    </div>
    <p class="task-card__title">{{ task.title }}</p>
    <div class="task-card__meta">
      <span class="prio" :class="`prio--${task.priority.toLowerCase()}`">{{
        PRIORITY_LABEL[task.priority]
      }}</span>
      <span v-if="task.dueDate" class="due" :class="{ 'due--overdue': task.isOverdue }">
        <span aria-hidden="true">📅</span> {{ formatDue(task.dueDate)
        }}<template v-if="task.isOverdue"> · overdue</template>
      </span>
      <span v-if="task.commentCount" class="muted small"
        ><span aria-hidden="true">💬</span> {{ task.commentCount }}</span
      >
      <span
        v-if="task.assignee"
        class="avatar avatar--sm task-card__assignee"
        :title="task.assignee.name"
      >
        {{ initials(task.assignee.name) }}
      </span>
    </div>
  </RouterLink>
</template>
