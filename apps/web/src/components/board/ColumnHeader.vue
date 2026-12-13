<script setup lang="ts">
import { nextTick, ref } from 'vue';
import type { BoardColumn } from '@/api/types';

const props = defineProps<{
  column: BoardColumn;
  canEdit: boolean;
  isFirst: boolean;
  isLast: boolean;
}>();
const emit = defineEmits<{ rename: [title: string]; move: [delta: -1 | 1]; remove: [] }>();

const editing = ref(false);
const title = ref('');
const input = ref<HTMLInputElement | null>(null);
const menuOpen = ref(false);

async function startEdit() {
  if (!props.canEdit) return;
  title.value = props.column.title;
  editing.value = true;
  await nextTick();
  input.value?.select();
}

function commit() {
  editing.value = false;
  const next = title.value.trim();
  if (next && next !== props.column.title) emit('rename', next);
}
</script>

<template>
  <header class="column__header">
    <span v-if="canEdit" class="column__drag" title="Drag to reorder column" aria-hidden="true"
      >⋮⋮</span
    >
    <input
      v-if="editing"
      ref="input"
      v-model="title"
      class="column__title-input"
      maxlength="100"
      aria-label="Column title"
      @keydown.enter.prevent="commit"
      @keydown.esc="editing = false"
      @blur="commit"
    />
    <h2 v-else class="column__title" @dblclick="startEdit">
      {{ column.title }}
      <span v-if="column.isDone" class="badge badge--success" title="Tasks here count as completed"
        >done</span
      >
    </h2>
    <span class="column__count" :aria-label="`${column.tasks.length} tasks`">{{
      column.tasks.length
    }}</span>
    <div v-if="canEdit" class="column__menu">
      <button
        type="button"
        class="icon-btn"
        :aria-expanded="menuOpen"
        :aria-label="`Actions for column ${column.title}`"
        @click="menuOpen = !menuOpen"
      >
        ⋯
      </button>
      <div v-if="menuOpen" class="menu" role="menu" @click="menuOpen = false">
        <button type="button" role="menuitem" class="menu__item" @click="startEdit">Rename</button>
        <button
          type="button"
          role="menuitem"
          class="menu__item"
          :disabled="isFirst"
          @click="emit('move', -1)"
        >
          Move left
        </button>
        <button
          type="button"
          role="menuitem"
          class="menu__item"
          :disabled="isLast"
          @click="emit('move', 1)"
        >
          Move right
        </button>
        <button
          type="button"
          role="menuitem"
          class="menu__item menu__item--danger"
          @click="emit('remove')"
        >
          Delete
        </button>
      </div>
    </div>
  </header>
</template>
