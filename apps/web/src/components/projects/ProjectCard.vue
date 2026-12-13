<script setup lang="ts">
import { RouterLink } from 'vue-router';
import type { Project } from '@/api/types';

defineProps<{ project: Project }>();
</script>

<template>
  <article class="card project-card">
    <h2 class="project-card__name">
      <RouterLink
        :to="{ name: 'board', params: { projectId: project.id } }"
        class="project-card__link"
      >
        {{ project.name }}
      </RouterLink>
    </h2>
    <p class="project-card__desc muted">{{ project.description || 'No description' }}</p>
    <div class="project-card__meta">
      <span class="badge" :class="{ 'badge--owner': project.myRole === 'OWNER' }">{{
        project.myRole.toLowerCase()
      }}</span>
      <span class="muted">{{ project.taskCount }} tasks · {{ project.memberCount }} members</span>
    </div>
  </article>
</template>
