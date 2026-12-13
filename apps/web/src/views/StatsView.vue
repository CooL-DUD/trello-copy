<script setup lang="ts">
import { computed, watch } from 'vue';
import { RouterLink } from 'vue-router';
import { insightsApi } from '@/api/insights';
import { formatDue, PRIORITY_LABEL } from '@/components/board/format';
import ProjectTabs from '@/components/projects/ProjectTabs.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import ErrorState from '@/components/ui/ErrorState.vue';
import LoadingState from '@/components/ui/LoadingState.vue';
import { useAsync } from '@/composables/useAsync';
import { useProject } from '@/composables/useProject';

const props = defineProps<{ projectId: string }>();
const projectId = computed(() => props.projectId);
const { project } = useProject(projectId);
const {
  data: stats,
  loading,
  error,
  run,
  retry,
} = useAsync((id: string) => insightsApi.stats(id).then((r) => r.stats));
watch(projectId, (id) => run(id), { immediate: true });

const maxOf = (values: number[]) => Math.max(1, ...values);
const pct = (value: number, max: number) => `${Math.round((value / max) * 100)}%`;
const statusMax = computed(() => maxOf(stats.value?.byStatus.map((s) => s.count) ?? []));
const assigneeMax = computed(() => maxOf(stats.value?.byAssignee.map((a) => a.total) ?? []));
const dayMax = computed(() => maxOf(stats.value?.completedPerDay.map((d) => d.count) ?? []));
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { weekday: 'short' });
</script>

<template>
  <section>
    <ProjectTabs v-if="project" :project="project" />
    <LoadingState v-if="loading && !stats" label="Calculating statistics…" />
    <ErrorState v-else-if="error" :message="error" @retry="retry" />
    <EmptyState
      v-else-if="stats && stats.totals.total === 0"
      icon="📊"
      title="No tasks yet"
      description="Statistics appear once the board has tasks."
    />
    <div v-else-if="stats" class="stats">
      <div class="kpis">
        <div class="kpi card">
          <span class="kpi__value">{{ stats.totals.total }}</span><span class="kpi__label"
            >Total tasks</span
          >
        </div>
        <div class="kpi card">
          <span class="kpi__value">{{ stats.totals.open }}</span><span class="kpi__label"
            >Open</span
          >
        </div>
        <div class="kpi card kpi--danger">
          <span class="kpi__value">{{ stats.totals.overdue }}</span><span class="kpi__label"
            >Overdue</span
          >
        </div>
        <div class="kpi card kpi--success">
          <span class="kpi__value">{{ stats.totals.completedLastWeek }}</span><span
            class="kpi__label"
            >Closed in 7 days</span
          >
        </div>
      </div>

      <div class="settings__grid">
        <section class="card" aria-labelledby="by-status">
          <h2 id="by-status" class="card__title">Tasks by status</h2>
          <dl class="bars">
            <template v-for="s in stats.byStatus" :key="s.columnId">
              <dt>{{ s.title }}</dt>
              <dd><span class="bar" :style="{ width: pct(s.count, statusMax) }" />{{ s.count }}</dd>
            </template>
          </dl>
        </section>

        <section class="card" aria-labelledby="by-assignee">
          <h2 id="by-assignee" class="card__title">Tasks by assignee</h2>
          <table class="table">
            <thead>
              <tr>
                <th scope="col">Assignee</th>
                <th scope="col">Total</th>
                <th scope="col">Open</th>
                <th scope="col">Overdue</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="a in stats.byAssignee" :key="a.assignee?.id ?? 'none'">
                <th scope="row">
                  {{ a.assignee?.name ?? 'Unassigned' }}
                  <span
                    class="bar bar--thin"
                    :style="{ width: pct(a.total, assigneeMax) }"
                    aria-hidden="true"
                  />
                </th>
                <td>{{ a.total }}</td>
                <td>{{ a.open }}</td>
                <td :class="{ 'text-danger': a.overdue }">{{ a.overdue }}</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section class="card" aria-labelledby="closed-week">
          <h2 id="closed-week" class="card__title">Closed in the last 7 days</h2>
          <ol class="days">
            <li
              v-for="d in stats.completedPerDay"
              :key="d.date"
              :aria-label="`${d.date}: ${d.count} closed`"
            >
              <span class="days__bar" :style="{ height: pct(d.count, dayMax) }" />
              <span class="days__count">{{ d.count }}</span>
              <span class="days__label">{{ day(d.date) }}</span>
            </li>
          </ol>
          <h3 class="card__subtitle">By priority</h3>
          <p class="row">
            <span
              v-for="p in stats.byPriority"
              :key="p.priority"
              class="prio"
              :class="`prio--${p.priority.toLowerCase()}`"
            >
              {{ PRIORITY_LABEL[p.priority] }}: {{ p.count }}
            </span>
          </p>
        </section>

        <section class="card" aria-labelledby="overdue-list">
          <h2 id="overdue-list" class="card__title">Overdue tasks</h2>
          <p v-if="stats.overdueTasks.length === 0" class="muted">Nothing is overdue 🎉</p>
          <ul v-else class="list">
            <li v-for="t in stats.overdueTasks" :key="t.id" class="list__item">
              <RouterLink :to="{ name: 'task', params: { projectId, taskId: t.id } }">{{
                t.title
              }}</RouterLink>
              <span class="small"
                ><span class="text-danger">{{ formatDue(t.dueDate) }}</span> ·
                {{ t.assignee?.name ?? 'Unassigned' }}</span
              >
            </li>
          </ul>
        </section>
      </div>
    </div>
  </section>
</template>
