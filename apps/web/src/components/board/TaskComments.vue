<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import { boardApi } from '@/api/board';
import type { Comment } from '@/api/types';
import ErrorState from '@/components/ui/ErrorState.vue';
import LoadingState from '@/components/ui/LoadingState.vue';
import { errorMessage, useAsync } from '@/composables/useAsync';
import { useAuthStore } from '@/stores/auth';
import { useBoardStore } from '@/stores/board';
import { useToastStore } from '@/stores/toasts';

const props = defineProps<{ projectId: string; taskId: string; canEdit: boolean }>();
const emit = defineEmits<{ changed: [delta: number] }>();
const auth = useAuthStore();
const toasts = useToastStore();

const {
  data: comments,
  loading,
  error,
  run,
  retry,
} = useAsync(() => boardApi.comments(props.projectId, props.taskId).then((r) => r.comments));
onMounted(run);

const body = ref('');
const posting = ref(false);
async function add() {
  if (!body.value.trim()) return;
  posting.value = true;
  try {
    const { comment } = await boardApi.addComment(props.projectId, props.taskId, body.value);
    comments.value = [...(comments.value ?? []), comment];
    body.value = '';
    emit('changed', 1);
  } catch (err) {
    toasts.error(errorMessage(err));
  } finally {
    posting.value = false;
  }
}

const editingId = ref<string | null>(null);
const editBody = ref('');
function startEdit(c: Comment) {
  editingId.value = c.id;
  editBody.value = c.body;
}
async function saveEdit(c: Comment) {
  try {
    const { comment } = await boardApi.editComment(
      props.projectId,
      props.taskId,
      c.id,
      editBody.value,
    );
    comments.value = comments.value?.map((x) => (x.id === c.id ? comment : x)) ?? null;
    editingId.value = null;
  } catch (err) {
    toasts.error(errorMessage(err));
  }
}
async function remove(c: Comment) {
  if (!window.confirm('Delete this comment?')) return;
  const before = comments.value;
  comments.value = comments.value?.filter((x) => x.id !== c.id) ?? null; // optimistic
  try {
    await boardApi.deleteComment(props.projectId, props.taskId, c.id);
    emit('changed', -1);
  } catch (err) {
    comments.value = before;
    toasts.error(errorMessage(err));
  }
}

/** Realtime hook: called by the board when another user comments. */
function applyRemote(comment: Comment, deleted = false) {
  const list = comments.value ?? [];
  comments.value = deleted
    ? list.filter((c) => c.id !== comment.id)
    : list.some((c) => c.id === comment.id)
      ? list.map((c) => (c.id === comment.id ? comment : c))
      : [...list, comment];
}
defineExpose({ applyRemote });

const board = useBoardStore();
watch(
  () => board.remoteComment,
  (change) => {
    if (change && change.comment.taskId === props.taskId)
      applyRemote(change.comment, change.deleted);
  },
);

const time = (iso: string) => new Date(iso).toLocaleString();
</script>

<template>
  <section class="comments" aria-labelledby="comments-title">
    <h3 id="comments-title" class="section-title">Comments</h3>
    <form v-if="canEdit" class="form comments__form" @submit.prevent="add">
      <label class="sr-only" for="comment-body">Write a comment</label>
      <textarea
        id="comment-body"
        v-model="body"
        rows="2"
        maxlength="5000"
        placeholder="Write a comment…"
      />
      <div class="row">
        <button type="submit" class="btn btn--primary btn--sm" :disabled="posting || !body.trim()">
          Comment
        </button>
      </div>
    </form>
    <LoadingState v-if="loading && !comments" label="Loading comments…" />
    <ErrorState v-else-if="error" :message="error" @retry="retry" />
    <p v-else-if="!comments?.length" class="muted small">No comments yet.</p>
    <ul v-else class="comments__list">
      <li v-for="c in comments" :key="c.id" class="comment">
        <div class="comment__head">
          <strong>{{ c.author.name }}</strong>
          <span class="muted small"
            >{{ time(c.createdAt) }}<template v-if="c.edited"> · edited</template></span
          >
        </div>
        <form v-if="editingId === c.id" class="form" @submit.prevent="saveEdit(c)">
          <label class="sr-only" :for="`edit-${c.id}`">Edit comment</label>
          <textarea :id="`edit-${c.id}`" v-model="editBody" rows="2" maxlength="5000" />
          <div class="row">
            <button type="submit" class="btn btn--primary btn--sm" :disabled="!editBody.trim()">
              Save
            </button>
            <button type="button" class="btn btn--ghost btn--sm" @click="editingId = null">
              Cancel
            </button>
          </div>
        </form>
        <p v-else class="comment__body">{{ c.body }}</p>
        <div v-if="canEdit && c.author.id === auth.user?.id && editingId !== c.id" class="row">
          <button type="button" class="btn btn--link small" @click="startEdit(c)">Edit</button>
          <button type="button" class="btn btn--link small" @click="remove(c)">Delete</button>
        </div>
      </li>
    </ul>
  </section>
</template>
