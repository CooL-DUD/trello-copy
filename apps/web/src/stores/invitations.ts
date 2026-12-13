import { defineStore } from 'pinia';
import { computed, ref } from 'vue';
import { invitationsApi } from '@/api/projects';
import type { Invitation } from '@/api/types';

/** The current user's pending invitations (inbox + bell badge). Updated in real time. */
export const useInvitationsStore = defineStore('invitations', () => {
  const items = ref<Invitation[]>([]);
  const loaded = ref(false);
  const count = computed(() => items.value.length);

  async function load() {
    items.value = (await invitationsApi.inbox()).invitations;
    loaded.value = true;
  }

  function upsert(invitation: Invitation) {
    const others = items.value.filter((i) => i.id !== invitation.id);
    items.value = invitation.status === 'PENDING' ? [invitation, ...others] : others;
  }

  function remove(id: string) {
    items.value = items.value.filter((i) => i.id !== id);
  }

  async function respond(id: string, accept: boolean) {
    const { invitation } = accept
      ? await invitationsApi.accept(id)
      : await invitationsApi.decline(id);
    remove(id);
    return invitation;
  }

  function reset() {
    items.value = [];
    loaded.value = false;
  }

  return { items, loaded, count, load, upsert, remove, respond, reset };
});
