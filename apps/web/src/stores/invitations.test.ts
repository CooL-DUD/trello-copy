import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { invitation } from '@/test/fixtures';
import { mockFetch } from '@/test/fetch-mock';
import { useInvitationsStore } from './invitations';

describe('invitations store', () => {
  beforeEach(() => setActivePinia(createPinia()));
  afterEach(() => vi.unstubAllGlobals());

  it('loads the inbox and counts pending invitations', async () => {
    mockFetch(() => ({
      status: 200,
      body: { invitations: [invitation(), invitation({ id: 'inv2' })] },
    }));
    const store = useInvitationsStore();
    await store.load();
    expect(store.count).toBe(2);
  });

  it('upsert adds new pending invitations on top and drops non-pending ones', () => {
    const store = useInvitationsStore();
    store.upsert(invitation({ id: 'a' }));
    store.upsert(invitation({ id: 'b' }));
    expect(store.items.map((i) => i.id)).toEqual(['b', 'a']);
    store.upsert(invitation({ id: 'a', status: 'REVOKED' }));
    expect(store.items.map((i) => i.id)).toEqual(['b']);
  });

  it('accepting removes the invitation from the inbox', async () => {
    mockFetch(() => ({ status: 200, body: { invitation: invitation({ status: 'ACCEPTED' }) } }));
    const store = useInvitationsStore();
    store.upsert(invitation());
    await store.respond('inv1', true);
    expect(store.count).toBe(0);
  });
});
