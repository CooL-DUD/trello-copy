<script setup lang="ts">
import { RouterLink } from 'vue-router';
import type { Project } from '@/api/types';

defineProps<{ project: Project }>();
</script>

<template>
  <div class="project-header">
    <div class="project-header__title">
      <h1 class="page__title">{{ project.name }}</h1>
      <span class="badge" :class="{ 'badge--owner': project.myRole === 'OWNER' }">{{
        project.myRole.toLowerCase()
      }}</span>
      <span v-if="project.archivedAt" class="badge badge--warning">archived</span>
    </div>
    <nav class="tabs" aria-label="Project sections">
      <RouterLink :to="{ name: 'board', params: { projectId: project.id } }" class="tab"
        >Board</RouterLink
      >
      <RouterLink :to="{ name: 'stats', params: { projectId: project.id } }" class="tab"
        >Statistics</RouterLink
      >
      <RouterLink :to="{ name: 'project-settings', params: { projectId: project.id } }" class="tab">
        {{ project.myRole === 'OWNER' ? 'Settings & members' : 'Members' }}
      </RouterLink>
    </nav>
  </div>
</template>
