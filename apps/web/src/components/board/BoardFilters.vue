<script setup lang="ts">
import { onBeforeUnmount, reactive, watch } from 'vue';
import type { BoardFilters, Priority } from '@/api/types';
import { useBoardStore } from '@/stores/board';

const board = useBoardStore();
const form = reactive<{
  q: string;
  assigneeId: string;
  labelId: string;
  priority: '' | Priority;
  overdue: boolean;
}>({
  q: '',
  assigneeId: '',
  labelId: '',
  priority: '',
  overdue: false,
});

let timer: ReturnType<typeof setTimeout> | undefined;
function apply() {
  const next: BoardFilters = {
    q: form.q.trim() || undefined,
    assigneeId: form.assigneeId || undefined,
    labelId: form.labelId || undefined,
    priority: form.priority || undefined,
    overdue: form.overdue || undefined,
  };
  void board.setFilters(next);
}
// Debounce typing; selects apply almost instantly.
watch(form, () => {
  clearTimeout(timer);
  timer = setTimeout(apply, 300);
});
onBeforeUnmount(() => clearTimeout(timer));

function clear() {
  Object.assign(form, { q: '', assigneeId: '', labelId: '', priority: '', overdue: false });
}
</script>

<template>
  <form class="filters" role="search" aria-label="Filter tasks" @submit.prevent="apply">
    <label class="field filters__search">
      <span class="sr-only">Search tasks</span>
      <input v-model="form.q" type="search" placeholder="Search tasks…" />
    </label>
    <label class="field">
      <span class="sr-only">Assignee</span>
      <select v-model="form.assigneeId">
        <option value="">All assignees</option>
        <option value="unassigned">Unassigned</option>
        <option v-for="m in board.members" :key="m.userId" :value="m.userId">{{ m.name }}</option>
      </select>
    </label>
    <label class="field">
      <span class="sr-only">Label</span>
      <select v-model="form.labelId">
        <option value="">All labels</option>
        <option v-for="l in board.labels" :key="l.id" :value="l.id">{{ l.name }}</option>
      </select>
    </label>
    <label class="field">
      <span class="sr-only">Priority</span>
      <select v-model="form.priority">
        <option value="">Any priority</option>
        <option value="HIGH">High</option>
        <option value="MEDIUM">Medium</option>
        <option value="LOW">Low</option>
      </select>
    </label>
    <label class="toggle">
      <input v-model="form.overdue" type="checkbox" />
      <span>Overdue</span>
    </label>
    <button v-if="board.hasFilters" type="button" class="btn btn--sm btn--secondary" @click="clear">
      Clear
    </button>
  </form>
</template>
