<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { boardApi } from '@/api/board';
import { ApiError } from '@/api/client';
import type { Priority, TaskDetail } from '@/api/types';
import BaseModal from '@/components/ui/BaseModal.vue';
import ErrorState from '@/components/ui/ErrorState.vue';
import LoadingState from '@/components/ui/LoadingState.vue';
import { errorMessage, useAsync } from '@/composables/useAsync';
import { useBoardStore } from '@/stores/board';
import { useToastStore } from '@/stores/toasts';
import { useBoardContext } from './context';
import { formatDue, toDateInput } from './format';
import TaskActivity from './TaskActivity.vue';
import TaskComments from './TaskComments.vue';

const props = defineProps<{ projectId: string; taskId: string }>();
const router = useRouter();
const board = useBoardStore();
const toasts = useToastStore();
const { canEdit } = useBoardContext();

const {
  data: task,
  loading,
  error,
  run,
  retry,
} = useAsync((id: string) => boardApi.getTask(props.projectId, id).then((r) => r.task));
watch(
  () => props.taskId,
  (id) => run(id),
  { immediate: true },
);

interface FormState {
  title: string;
  description: string;
  assigneeId: string;
  dueDate: string;
  priority: Priority;
  labelIds: string[];
}
const form = reactive<FormState>({
  title: '',
  description: '',
  assigneeId: '',
  dueDate: '',
  priority: 'MEDIUM',
  labelIds: [],
});

function fill(t: TaskDetail) {
  Object.assign(form, {
    title: t.title,
    description: t.description,
    assigneeId: t.assignee?.id ?? '',
    dueDate: toDateInput(t.dueDate),
    priority: t.priority,
    labelIds: [...t.labelIds],
  });
}
watch(task, (t) => t && fill(t));

const dirty = computed(() => {
  const t = task.value;
  if (!t) return false;
  return (
    form.title !== t.title ||
    form.description !== t.description ||
    form.assigneeId !== (t.assignee?.id ?? '') ||
    form.dueDate !== toDateInput(t.dueDate) ||
    form.priority !== t.priority ||
    [...form.labelIds].sort().join() !== [...t.labelIds].sort().join()
  );
});

/** Latest server state when a save hit 409 VERSION_CONFLICT. */
const conflict = ref<TaskDetail | null>(null);
const saving = ref(false);
const saveError = ref<string | null>(null);

async function save(version = task.value?.version) {
  if (!task.value || version === undefined) return;
  saving.value = true;
  saveError.value = null;
  const assignee = board.members.find((m) => m.userId === form.assigneeId);
  try {
    const updated = await board.updateTask(
      task.value.id,
      version,
      {
        title: form.title,
        description: form.description,
        assigneeId: form.assigneeId || null,
        dueDate: form.dueDate || null,
        priority: form.priority,
        labelIds: form.labelIds,
      },
      // optimistic preview on the card
      {
        title: form.title,
        priority: form.priority,
        labelIds: form.labelIds,
        assignee: assignee ? { id: assignee.userId, name: assignee.name } : null,
      },
    );
    task.value = updated;
    conflict.value = null;
    toasts.success('Task saved');
  } catch (err) {
    if (err instanceof ApiError && err.isVersionConflict) {
      conflict.value = (err.details as { task?: TaskDetail } | undefined)?.task ?? null;
    } else {
      saveError.value = errorMessage(err);
    }
  } finally {
    saving.value = false;
  }
}

/** Conflict resolution: discard my edits and show the latest version. */
function loadLatest() {
  if (conflict.value) {
    task.value = conflict.value;
    fill(conflict.value);
  } else {
    void retry();
  }
  conflict.value = null;
}

/** Conflict resolution: re-apply my edits on top of the latest version. */
function overwrite() {
  if (conflict.value) void save(conflict.value.version);
}

const targetColumn = ref('');
watch(task, (t) => (targetColumn.value = t?.columnId ?? ''));
async function moveTo() {
  if (!task.value || targetColumn.value === task.value.columnId) return;
  const column = board.columns.find((c) => c.id === targetColumn.value);
  try {
    await board.moveTask(task.value.id, targetColumn.value, column?.tasks.length ?? 0);
    await run(task.value.id);
    toasts.success(`Moved to ${column?.title ?? 'column'}`);
  } catch (err) {
    toasts.error(
      err instanceof ApiError && err.isVersionConflict
        ? 'The task was changed meanwhile — reloaded.'
        : errorMessage(err),
    );
    await run(props.taskId);
  }
}

async function remove() {
  if (!task.value || !window.confirm('Delete this task? This cannot be undone.')) return;
  try {
    await board.deleteTask(task.value.id);
    toasts.success('Task deleted');
    close();
  } catch (err) {
    toasts.error(errorMessage(err));
  }
}

function onCommentsChanged(delta: number) {
  const found = task.value && board.findTask(task.value.id);
  if (found) found.task.commentCount += delta;
}

function close() {
  void router.push({ name: 'board', params: { projectId: props.projectId } });
}

const columnTitle = computed(
  () => board.columns.find((c) => c.id === task.value?.columnId)?.title ?? '',
);
</script>

<template>
  <BaseModal :title="task?.title ?? 'Task'" size="lg" @close="close">
    <LoadingState v-if="loading && !task" label="Loading task…" />
    <ErrorState v-else-if="error" :message="error" @retry="retry" />
    <div v-else-if="task" class="task-modal">
      <div class="task-modal__main">
        <div v-if="conflict" class="conflict" role="alert">
          <p>
            <strong>This task was changed by someone else</strong> while you were editing (now
            version {{ conflict.version }}).
          </p>
          <div class="row">
            <button type="button" class="btn btn--secondary btn--sm" @click="loadLatest">
              Load latest (discard mine)
            </button>
            <button type="button" class="btn btn--primary btn--sm" @click="overwrite">
              Keep my changes
            </button>
          </div>
        </div>

        <p class="muted small">
          In <strong>{{ columnTitle }}</strong> · created by {{ task.createdBy.name }} ·
          {{ new Date(task.createdAt).toLocaleDateString() }}
          <span v-if="task.isOverdue" class="badge badge--danger"
            >overdue since {{ formatDue(task.dueDate) }}</span
          >
        </p>

        <form class="form" @submit.prevent="save()">
          <p v-if="saveError" class="form__error" role="alert">{{ saveError }}</p>
          <label class="field">
            <span class="field__label">Title</span>
            <input v-model="form.title" required maxlength="200" :disabled="!canEdit" />
          </label>
          <label class="field">
            <span class="field__label">Description</span>
            <textarea
              v-model="form.description"
              rows="5"
              maxlength="10000"
              :disabled="!canEdit"
              placeholder="Add details…"
            />
          </label>
          <div class="task-modal__fields">
            <label class="field">
              <span class="field__label">Assignee</span>
              <select v-model="form.assigneeId" :disabled="!canEdit">
                <option value="">Unassigned</option>
                <option v-for="m in board.members" :key="m.userId" :value="m.userId">
                  {{ m.name }}
                </option>
              </select>
            </label>
            <label class="field">
              <span class="field__label">Due date</span>
              <input v-model="form.dueDate" type="date" :disabled="!canEdit" />
            </label>
            <label class="field">
              <span class="field__label">Priority</span>
              <select v-model="form.priority" :disabled="!canEdit">
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
              </select>
            </label>
          </div>
          <fieldset class="labels-picker" :disabled="!canEdit">
            <legend class="field__label">Labels</legend>
            <label v-for="l in board.labels" :key="l.id" class="label-option">
              <input v-model="form.labelIds" type="checkbox" :value="l.id" />
              <span class="label-chip" :style="{ background: l.color }">{{ l.name }}</span>
            </label>
          </fieldset>
          <div v-if="canEdit" class="row">
            <button
              type="submit"
              class="btn btn--primary"
              :disabled="saving || !dirty || !form.title.trim()"
            >
              {{ saving ? 'Saving…' : 'Save changes' }}
            </button>
            <button v-if="dirty" type="button" class="btn btn--ghost" @click="fill(task)">
              Reset
            </button>
          </div>
        </form>

        <TaskComments
          :project-id="projectId"
          :task-id="task.id"
          :can-edit="canEdit"
          @changed="onCommentsChanged"
        />
      </div>

      <aside class="task-modal__side" aria-label="Task actions">
        <template v-if="canEdit">
          <label class="field">
            <span class="field__label">Move to column</span>
            <select v-model="targetColumn" @change="moveTo">
              <option v-for="c in board.columns" :key="c.id" :value="c.id">{{ c.title }}</option>
            </select>
          </label>
          <button type="button" class="btn btn--danger btn--block" @click="remove">
            Delete task
          </button>
        </template>
        <TaskActivity :key="task.version" :project-id="projectId" :task-id="task.id" />
      </aside>
    </div>
  </BaseModal>
</template>
