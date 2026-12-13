<script setup lang="ts">
import { reactive, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { insightsApi, type MyTasksQuery } from '@/api/insights';
import { formatDue, PRIORITY_LABEL } from '@/components/board/format';
import EmptyState from '@/components/ui/EmptyState.vue';
import ErrorState from '@/components/ui/ErrorState.vue';
import LoadingState from '@/components/ui/LoadingState.vue';
import { useAsync } from '@/composables/useAsync';

const query = reactive<
  Required<Pick<MyTasksQuery, 'page' | 'pageSize' | 'status' | 'sort'>> & { q: string }
>({
  page: 1,
  pageSize: 10,
  status: 'open',
  sort: 'dueDate',
  q: '',
});
const { data, loading, error, run, retry } = useAsync((q: MyTasksQuery) => insightsApi.myTasks(q));

let timer: ReturnType<typeof setTimeout> | undefined;
watch(
  () => [query.status, query.sort, query.q],
  () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (query.page !== 1) query.page = 1;
      else void run({ ...query, q: query.q || undefined });
    }, 250);
  },
);
watch(
  () => query.page,
  () => run({ ...query, q: query.q || undefined }),
  { immediate: true },
);
</script>

<template>
  <section>
    <div class="page__header">
      <h1 class="page__title">My tasks</h1>
      <form class="filters" role="search" aria-label="Filter my tasks" @submit.prevent>
        <label class="field">
          <span class="sr-only">Search</span>
          <input v-model="query.q" type="search" placeholder="Search…" />
        </label>
        <label class="field">
          <span class="sr-only">Status</span>
          <select v-model="query.status">
            <option value="open">Open</option>
            <option value="done">Done</option>
            <option value="all">All</option>
          </select>
        </label>
        <label class="field">
          <span class="sr-only">Sort by</span>
          <select v-model="query.sort">
            <option value="dueDate">Due date</option>
            <option value="priority">Priority</option>
            <option value="updatedAt">Recently updated</option>
          </select>
        </label>
      </form>
    </div>

    <LoadingState v-if="loading && !data" label="Loading your tasks…" />
    <ErrorState v-else-if="error" :message="error" @retry="retry" />
    <EmptyState
      v-else-if="data && data.items.length === 0"
      icon="✅"
      title="No tasks here"
      description="Tasks assigned to you in any project will show up on this page."
    />
    <template v-else-if="data">
      <div class="card table-wrap" :aria-busy="loading">
        <table class="table">
          <thead>
            <tr>
              <th scope="col">Task</th>
              <th scope="col">Project</th>
              <th scope="col">Status</th>
              <th scope="col">Priority</th>
              <th scope="col">Due</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="t in data.items" :key="t.id" :class="{ 'row--overdue': t.isOverdue }">
              <th scope="row">
                <RouterLink
                  :to="{ name: 'task', params: { projectId: t.project.id, taskId: t.id } }"
                  >{{ t.title }}</RouterLink
                >
              </th>
              <td>{{ t.project.name }}</td>
              <td>{{ t.column.title }}</td>
              <td>
                <span class="prio" :class="`prio--${t.priority.toLowerCase()}`">{{
                  PRIORITY_LABEL[t.priority]
                }}</span>
              </td>
              <td :class="{ 'text-danger': t.isOverdue }">
                {{ t.dueDate ? formatDue(t.dueDate) : '—'
                }}<template v-if="t.isOverdue"> (overdue)</template>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <nav class="pagination" aria-label="Pagination">
        <button
          type="button"
          class="btn btn--secondary btn--sm"
          :disabled="query.page <= 1"
          @click="query.page--"
        >
          ← Previous
        </button>
        <span aria-live="polite"
          >Page {{ data.page }} of {{ data.totalPages }} · {{ data.total }} tasks</span
        >
        <button
          type="button"
          class="btn btn--secondary btn--sm"
          :disabled="query.page >= data.totalPages"
          @click="query.page++"
        >
          Next →
        </button>
      </nav>
    </template>
  </section>
</template>
