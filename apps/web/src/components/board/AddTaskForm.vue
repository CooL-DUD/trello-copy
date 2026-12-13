<script setup lang="ts">
import { nextTick, ref } from 'vue';

const emit = defineEmits<{ add: [title: string] }>();
const open = ref(false);
const title = ref('');
const input = ref<HTMLTextAreaElement | null>(null);

async function start() {
  open.value = true;
  await nextTick();
  input.value?.focus();
}

function submit() {
  const value = title.value.trim();
  if (!value) return;
  emit('add', value);
  title.value = '';
  input.value?.focus();
}
</script>

<template>
  <form v-if="open" class="add-task" @submit.prevent="submit">
    <label class="sr-only" for="new-task-title">Task title</label>
    <textarea
      id="new-task-title"
      ref="input"
      v-model="title"
      rows="2"
      maxlength="200"
      placeholder="Task title…"
      @keydown.enter.exact.prevent="submit"
      @keydown.esc="open = false"
    />
    <div class="row">
      <button type="submit" class="btn btn--primary btn--sm">Add</button>
      <button type="button" class="btn btn--ghost btn--sm" @click="open = false">Cancel</button>
    </div>
  </form>
  <button v-else type="button" class="add-task__open" @click="start">+ Add a task</button>
</template>
