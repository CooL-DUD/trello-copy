<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { RouterLink, RouterView, useRouter } from 'vue-router';
import type { Invitation } from '@/api/types';
import ConnectionIndicator from '@/components/ConnectionIndicator.vue';
import { useAuthStore } from '@/stores/auth';
import { useInvitationsStore } from '@/stores/invitations';
import { useRealtimeStore } from '@/stores/realtime';
import { useToastStore } from '@/stores/toasts';

const auth = useAuthStore();
const invitations = useInvitationsStore();
const router = useRouter();
const realtime = useRealtimeStore();
const toasts = useToastStore();
const menuOpen = ref(false);

// Personal notifications delivered to the `user:<id>` room.
const off = realtime.on((event, { data }) => {
  if (event === 'invitation:created') {
    const inv = data as Invitation;
    if (inv.invitee.id !== auth.user?.id) return;
    invitations.upsert(inv);
    toasts.push('info', `${inv.inviter.name} invited you to ${inv.project.name}`, {
      action: { label: 'View', run: () => void router.push({ name: 'invitations' }) },
    });
  } else if (event === 'invitation:revoked') {
    invitations.remove((data as Invitation).id);
  }
});

onMounted(() => {
  realtime.connect();
  invitations.load().catch(() => undefined);
});
onBeforeUnmount(off);

async function logout() {
  await auth.logout();
  realtime.disconnect();
  invitations.reset();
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
      <RouterLink to="/my-tasks" class="nav-link">My tasks</RouterLink>
      <RouterLink to="/profile" class="nav-link">Profile</RouterLink>
    </nav>

    <div class="topbar__right">
      <ConnectionIndicator />
      <RouterLink
        to="/invitations"
        class="bell"
        :aria-label="
          invitations.count ? `Invitations, ${invitations.count} pending` : 'Invitations'
        "
      >
        <span aria-hidden="true">🔔</span>
        <span v-if="invitations.count" class="bell__badge" aria-hidden="true">{{
          invitations.count
        }}</span>
      </RouterLink>
      <RouterLink to="/profile" class="topbar__user" :title="auth.user?.email">{{
        auth.user?.name
      }}</RouterLink>
      <button type="button" class="btn btn--ghost" @click="logout">Sign out</button>
    </div>
  </header>

  <div v-if="realtime.status === 'offline'" class="offline-banner" role="alert">
    No connection — changes from others will appear after reconnecting…
  </div>
  <main id="main" class="page" tabindex="-1">
    <RouterView />
  </main>
</template>
