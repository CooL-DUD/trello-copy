<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { Invitation } from '@/api/types';
import EmptyState from '@/components/ui/EmptyState.vue';
import ErrorState from '@/components/ui/ErrorState.vue';
import LoadingState from '@/components/ui/LoadingState.vue';
import { errorMessage } from '@/composables/useAsync';
import { useInvitationsStore } from '@/stores/invitations';
import { useToastStore } from '@/stores/toasts';

const store = useInvitationsStore();
const toasts = useToastStore();
const router = useRouter();
const loading = ref(false);
const error = ref<string | null>(null);
const busy = ref<string | null>(null);

async function load() {
  loading.value = true;
  error.value = null;
  try {
    await store.load();
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    loading.value = false;
  }
}
onMounted(load);

async function respond(invitation: Invitation, accept: boolean) {
  busy.value = invitation.id;
  try {
    await store.respond(invitation.id, accept);
    if (accept) {
      toasts.success(`You joined ${invitation.project.name}`);
      await router.push({ name: 'board', params: { projectId: invitation.project.id } });
    } else {
      toasts.info('Invitation declined');
    }
  } catch (err) {
    toasts.error(errorMessage(err));
    void load();
  } finally {
    busy.value = null;
  }
}

const formatDate = (iso: string) => new Date(iso).toLocaleDateString();
</script>

<template>
  <section>
    <div class="page__header">
      <h1 class="page__title">Invitations</h1>
    </div>
    <LoadingState v-if="loading && !store.loaded" label="Loading invitations…" />
    <ErrorState v-else-if="error" :message="error" @retry="load" />
    <EmptyState
      v-else-if="store.items.length === 0"
      icon="✉️"
      title="No pending invitations"
      description="When someone invites you to a project, it will appear here instantly."
    />
    <ul v-else class="list card" aria-label="Pending invitations">
      <li v-for="inv in store.items" :key="inv.id" class="list__item invitation">
        <div>
          <div class="member__name">{{ inv.project.name }}</div>
          <div class="muted small">
            {{ inv.inviter.name }} invited you as <strong>{{ inv.role.toLowerCase() }}</strong> ·
            {{ formatDate(inv.createdAt) }}
          </div>
        </div>
        <div class="row">
          <button
            type="button"
            class="btn btn--secondary btn--sm"
            :disabled="busy === inv.id"
            @click="respond(inv, false)"
          >
            Decline
          </button>
          <button
            type="button"
            class="btn btn--primary btn--sm"
            :disabled="busy === inv.id"
            @click="respond(inv, true)"
          >
            Accept
          </button>
        </div>
      </li>
    </ul>
  </section>
</template>
