<script setup lang="ts">
import { ref } from 'vue';
import { RouterLink, RouterView, useRouter } from 'vue-router';
import { useAuthStore } from '@/stores/auth';

const auth = useAuthStore();
const router = useRouter();
const menuOpen = ref(false);

async function logout() {
  await auth.logout();
  await router.push({ name: 'login' });
}
</script>

<template>
  <a class="skip-link" href="#main">Skip to content</a>
  <header class="topbar">
    <RouterLink to="/projects" class="brand" aria-label="Trello Copy home">
      <span class="brand__logo" aria-hidden="true">▦</span>
      <span class="brand__name">Trello Copy</span>
    </RouterLink>

    <button
      type="button"
      class="icon-btn topbar__burger"
      :aria-expanded="menuOpen"
      aria-controls="main-nav"
      aria-label="Toggle navigation"
      @click="menuOpen = !menuOpen"
    >
      ☰
    </button>

    <nav
      id="main-nav"
      class="topbar__nav"
      :class="{ 'is-open': menuOpen }"
      aria-label="Main"
      @click="menuOpen = false"
    >
      <RouterLink to="/projects" class="nav-link">Projects</RouterLink>
      <slot name="nav" />
    </nav>

    <div class="topbar__right">
      <slot name="right" />
      <span class="topbar__user" :title="auth.user?.email">{{ auth.user?.name }}</span>
      <button type="button" class="btn btn--ghost" @click="logout">Sign out</button>
    </div>
  </header>

  <main id="main" class="page" tabindex="-1">
    <RouterView />
  </main>
</template>
