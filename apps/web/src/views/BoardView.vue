<script setup lang="ts">
import { computed } from 'vue';
import ErrorState from '@/components/ui/ErrorState.vue';
import LoadingState from '@/components/ui/LoadingState.vue';
import ProjectTabs from '@/components/projects/ProjectTabs.vue';
import { useProject } from '@/composables/useProject';

const props = defineProps<{ projectId: string }>();
const { project, loading, error, reload } = useProject(computed(() => props.projectId));
</script>

<template>
  <LoadingState v-if="loading && !project" />
  <ErrorState v-else-if="error" :message="error" @retry="reload" />
  <section v-else-if="project">
    <ProjectTabs :project="project" />
    <p class="muted">The board is coming in the next stage.</p>
  </section>
</template>
