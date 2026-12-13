<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterView } from 'vue-router';
import { VueDraggable } from 'vue-draggable-plus';
import { ApiError } from '@/api/client';
import type { BoardColumn } from '@/api/types';
import AddTaskForm from '@/components/board/AddTaskForm.vue';
import BoardFilters from '@/components/board/BoardFilters.vue';
import ColumnHeader from '@/components/board/ColumnHeader.vue';
import PresenceBar from '@/components/board/PresenceBar.vue';
import TaskCard from '@/components/board/TaskCard.vue';
import { provideBoardContext } from '@/components/board/context';
import EmptyState from '@/components/ui/EmptyState.vue';
import ErrorState from '@/components/ui/ErrorState.vue';
import LoadingState from '@/components/ui/LoadingState.vue';
import ProjectTabs from '@/components/projects/ProjectTabs.vue';
import { errorMessage } from '@/composables/useAsync';
import { useBoardRealtime } from '@/composables/useBoardRealtime';
import { useProject } from '@/composables/useProject';
import { useBoardStore } from '@/stores/board';
import { useToastStore } from '@/stores/toasts';

const props = defineProps<{ projectId: string }>();
const projectId = computed(() => props.projectId);
const { project, error: projectError, reload: reloadProject, canEdit } = useProject(projectId);
const board = useBoardStore();
const toasts = useToastStore();

provideBoardContext({ projectId, canEdit });
watch(projectId, (id) => board.load(id), { immediate: true });
useBoardRealtime(projectId);

// Drag & drop is disabled for viewers and while filters hide part of the tasks.
const canDrag = computed(() => canEdit.value && !board.hasFilters);

function reportError(err: unknown) {
  if (err instanceof ApiError && err.isVersionConflict) {
    toasts.error('Someone else changed this task meanwhile — the board was reloaded.');
  } else {
    toasts.error(errorMessage(err));
  }
}

let before: BoardColumn[] = [];
const onDragStart = () => {
  before = board.snapshot();
};

/** vue-draggable-plus already moved the card in the arrays; persist it (rolls back on error). */
function onTaskDrop(evt: {
  item: HTMLElement;
  to: HTMLElement;
  from: HTMLElement;
  newIndex?: number;
  oldIndex?: number;
}) {
  const taskId = evt.item.dataset['taskId'];
  const toColumnId = evt.to.dataset['columnId'];
  if (!taskId || !toColumnId || evt.newIndex === undefined) return;
  if (evt.from === evt.to && evt.oldIndex === evt.newIndex) return;
  board.moveTask(taskId, toColumnId, evt.newIndex, before).catch(reportError);
}

function onColumnDrop(evt: { item: HTMLElement; newIndex?: number; oldIndex?: number }) {
  const columnId = evt.item.dataset['columnId'];
  if (!columnId || evt.newIndex === undefined || evt.newIndex === evt.oldIndex) return;
  board.moveColumn(columnId, evt.newIndex, before).catch(reportError);
}

function shiftColumn(column: BoardColumn, delta: -1 | 1) {
  board.moveColumn(column.id, column.position + delta).catch(reportError);
}

async function addTask(columnId: string, title: string) {
  try {
    await board.createTask(columnId, { title });
  } catch (err) {
    reportError(err);
  }
}

async function renameColumn(columnId: string, title: string) {
  board.renameColumn(columnId, title).catch(reportError);
}

async function removeColumn(column: BoardColumn) {
  const count = column.tasks.length;
  const question = count
    ? `Delete column "${column.title}" and its ${count} task(s)? This cannot be undone.`
    : `Delete column "${column.title}"?`;
  if (!window.confirm(question)) return;
  board.deleteColumn(column.id, count > 0).catch(reportError);
}

const newColumn = ref('');
async function addColumn() {
  const title = newColumn.value.trim();
  if (!title) return;
  try {
    await board.addColumn(title);
    newColumn.value = '';
  } catch (err) {
    reportError(err);
  }
}
</script>

<template>
  <ErrorState v-if="projectError" :message="projectError" @retry="reloadProject" />
  <section v-else class="board-page">
    <ProjectTabs v-if="project" :project="project" />

    <div class="board-toolbar">
      <div class="board-toolbar__row">
        <BoardFilters />
        <PresenceBar />
      </div>
      <p v-if="board.hasFilters && canEdit" class="muted small" role="note">
        Drag & drop is paused while filters are active.
      </p>
      <p v-else-if="project && !canEdit" class="muted small" role="note">
        {{
          project.archivedAt
            ? 'This project is archived — read only.'
            : 'You have view-only access.'
        }}
      </p>
    </div>

    <LoadingState v-if="board.loading && board.columns.length === 0" label="Loading board…" />
    <ErrorState v-else-if="board.error" :message="board.error" @retry="board.reload" />
    <EmptyState
      v-else-if="board.columns.length === 0 && !canEdit"
      icon="🗂️"
      title="This board has no columns yet"
    />
    <div v-else class="board" aria-label="Board columns">
      <VueDraggable
        v-model="board.columns"
        class="board__columns"
        :animation="150"
        handle=".column__drag"
        :disabled="!canDrag"
        @start="onDragStart"
        @end="onColumnDrop"
      >
        <section
          v-for="(column, index) in board.columns"
          :key="column.id"
          class="column"
          :data-column-id="column.id"
          :aria-label="`Column ${column.title}`"
        >
          <ColumnHeader
            :column="column"
            :can-edit="canEdit"
            :is-first="index === 0"
            :is-last="index === board.columns.length - 1"
            @rename="renameColumn(column.id, $event)"
            @move="shiftColumn(column, $event)"
            @remove="removeColumn(column)"
          />
          <VueDraggable
            v-model="column.tasks"
            group="tasks"
            class="column__tasks"
            :data-column-id="column.id"
            :animation="150"
            :disabled="!canDrag"
            ghost-class="task-card--ghost"
            tag="div"
            role="list"
            @start="onDragStart"
            @end="onTaskDrop"
          >
            <div
              v-for="task in column.tasks"
              :key="task.id"
              role="listitem"
              :data-task-id="task.id"
            >
              <TaskCard :task="task" :project-id="projectId" />
            </div>
          </VueDraggable>
          <button
            v-if="(column.taskCount ?? 0) > column.tasks.length"
            type="button"
            class="btn btn--secondary btn--sm"
            @click="board.loadMore(column.id).catch(reportError)"
          >
            Show {{ Math.min(100, (column.taskCount ?? 0) - column.tasks.length) }} more of
            {{ column.taskCount }}
          </button>
          <p v-if="column.tasks.length === 0" class="column__empty muted small">
            {{ board.hasFilters ? 'No matching tasks' : 'No tasks yet' }}
          </p>
          <AddTaskForm v-if="canEdit" @add="addTask(column.id, $event)" />
        </section>
      </VueDraggable>

      <form v-if="canEdit" class="column column--new" @submit.prevent="addColumn">
        <label class="sr-only" for="new-column">New column title</label>
        <input id="new-column" v-model="newColumn" placeholder="+ Add column" maxlength="100" />
        <button v-if="newColumn.trim()" type="submit" class="btn btn--primary btn--sm">
          Add column
        </button>
      </form>
    </div>

    <RouterView />
  </section>
</template>
