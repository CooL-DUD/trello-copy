<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { projectsApi } from '@/api/projects';
import BaseModal from '@/components/ui/BaseModal.vue';
import EmptyState from '@/components/ui/EmptyState.vue';
import ErrorState from '@/components/ui/ErrorState.vue';
import LoadingState from '@/components/ui/LoadingState.vue';
import ProjectCard from '@/components/projects/ProjectCard.vue';
import { errorMessage, useAsync } from '@/composables/useAsync';

const router = useRouter();
const showArchived = ref(false);
const {
  data: projects,
  loading,
  error,
  run,
  retry,
} = useAsync((archived: boolean) => projectsApi.list(archived).then((r) => r.projects));
watch(showArchived, (v) => run(v), { immediate: true });

const creating = ref(false);
const form = reactive({ name: '', description: '' });
const createError = ref<string | null>(null);
const saving = ref(false);

function openCreate() {
  form.name = '';
  form.description = '';
  createError.value = null;
  creating.value = true;
}

async function create() {
  saving.value = true;
  createError.value = null;
  try {
    const { project } = await projectsApi.create({
      name: form.name,
      description: form.description,
    });
    creating.value = false;
    await router.push({ name: 'board', params: { projectId: project.id } });
  } catch (err) {
    createError.value = errorMessage(err);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section>
    <div class="page__header">
      <h1 class="page__title">{{ showArchived ? 'Archived projects' : 'Projects' }}</h1>
      <div class="row">
        <label class="toggle">
          <input v-model="showArchived" type="checkbox" />
          <span>Show archived</span>
        </label>
        <button type="button" class="btn btn--primary" @click="openCreate">+ New project</button>
      </div>
    </div>

    <LoadingState v-if="loading" label="Loading projects…" />
    <ErrorState v-else-if="error" :message="error" @retry="retry" />
    <EmptyState
      v-else-if="projects && projects.length === 0"
      icon="📋"
      :title="showArchived ? 'No archived projects' : 'No projects yet'"
      :description="
        showArchived
          ? 'Archived projects will show up here.'
          : 'Create a project or accept an invitation to get started.'
      "
    >
      <button v-if="!showArchived" type="button" class="btn btn--primary" @click="openCreate">
        Create project
      </button>
    </EmptyState>
    <div v-else class="grid">
      <ProjectCard v-for="project in projects" :key="project.id" :project="project" />
    </div>

    <BaseModal v-if="creating" title="New project" size="sm" @close="creating = false">
      <form id="create-project" class="form" @submit.prevent="create">
        <p v-if="createError" class="form__error" role="alert">{{ createError }}</p>
        <label class="field">
          <span class="field__label">Name</span>
          <input v-model="form.name" name="name" required maxlength="100" autofocus />
        </label>
        <label class="field">
          <span class="field__label">Description</span>
          <textarea v-model="form.description" name="description" maxlength="2000" rows="3" />
        </label>
      </form>
      <template #footer>
        <button type="button" class="btn btn--secondary" @click="creating = false">Cancel</button>
        <button
          type="submit"
          form="create-project"
          class="btn btn--primary"
          :disabled="saving || !form.name.trim()"
        >
          {{ saving ? 'Creating…' : 'Create' }}
        </button>
      </template>
    </BaseModal>
  </section>
</template>
