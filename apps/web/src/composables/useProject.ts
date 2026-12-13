import { computed, watch, type Ref } from 'vue';
import { projectsApi } from '@/api/projects';
import { useAsync } from './useAsync';

/** Loads the project for project-scoped pages and exposes role helpers. */
export function useProject(projectId: Ref<string>) {
  const state = useAsync((id: string) => projectsApi.get(id).then((r) => r.project));
  watch(projectId, (id) => state.run(id), { immediate: true });

  const role = computed(() => state.data.value?.myRole ?? 'VIEWER');
  const archived = computed(() => Boolean(state.data.value?.archivedAt));
  const canEdit = computed(
    () => (role.value === 'OWNER' || role.value === 'MEMBER') && !archived.value,
  );
  const isOwner = computed(() => role.value === 'OWNER');

  return {
    project: state.data,
    loading: state.loading,
    error: state.error,
    reload: state.retry,
    role,
    canEdit,
    isOwner,
    archived,
  };
}
