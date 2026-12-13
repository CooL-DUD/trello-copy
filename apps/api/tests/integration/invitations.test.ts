import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { subscribe, type RealtimeEvent } from '../../src/lib/events.js';
import { signUp } from '../helpers/auth.js';
import { resetDatabase, testPrisma } from '../helpers/db.js';
import { projectWithTeam } from '../helpers/projects.js';

const app = createApp();

async function setup() {
  const team = await projectWithTeam(app);
  const invitee = await signUp(app, { name: 'Invitee' });
  const base = `/api/projects/${team.project.id}/invitations`;
  return { ...team, invitee, base };
}

describe('invitations', () => {
  beforeEach(resetDatabase);
  afterAll(() => testPrisma.$disconnect());

  it('owner invites a registered user; invitee sees it in the inbox and gets a realtime event', async () => {
    const { owner, invitee, base } = await setup();
    const events: RealtimeEvent[] = [];
    const unsubscribe = subscribe((e) => events.push(e));

    const res = await owner.agent
      .post(base)
      .send({ email: invitee.user.email.toUpperCase(), role: 'VIEWER' })
      .expect(201);
    unsubscribe();
    expect(res.body.invitation).toMatchObject({ status: 'PENDING', role: 'VIEWER' });
    expect(events).toContainEqual(
      expect.objectContaining({ room: { userId: invitee.user.id }, event: 'invitation:created' }),
    );

    const inbox = await invitee.agent.get('/api/invitations').expect(200);
    expect(inbox.body.invitations).toHaveLength(1);
    expect(inbox.body.invitations[0].project.id).toBeDefined();
  });

  it('returns 404 for an email that is not registered', async () => {
    const { owner, base } = await setup();
    const res = await owner.agent.post(base).send({ email: 'ghost@test.dev' }).expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('rejects inviting an existing member or inviting twice (409)', async () => {
    const { owner, member, invitee, base } = await setup();
    await owner.agent.post(base).send({ email: member.user.email }).expect(409);
    await owner.agent.post(base).send({ email: invitee.user.email }).expect(201);
    const res = await owner.agent.post(base).send({ email: invitee.user.email }).expect(409);
    expect(res.body.error.message).toMatch(/pending/);
  });

  it('rejects invalid input (bad email, OWNER role)', async () => {
    const { owner, invitee, base } = await setup();
    await owner.agent.post(base).send({ email: 'nope' }).expect(400);
    await owner.agent.post(base).send({ email: invitee.user.email, role: 'OWNER' }).expect(400);
  });

  it('only owners can invite or list invitations', async () => {
    const { member, viewer, outsider, invitee, base } = await setup();
    await member.agent.post(base).send({ email: invitee.user.email }).expect(403);
    await viewer.agent.get(base).expect(403);
    await outsider.agent.get(base).expect(404);
  });

  it('accepting adds the user to the project with the invited role', async () => {
    const { owner, invitee, base, project } = await setup();
    const { body } = await owner.agent
      .post(base)
      .send({ email: invitee.user.email, role: 'VIEWER' });
    const res = await invitee.agent
      .post(`/api/invitations/${body.invitation.id}/accept`)
      .expect(200);
    expect(res.body.invitation.status).toBe('ACCEPTED');

    const projectRes = await invitee.agent.get(`/api/projects/${project.id}`).expect(200);
    expect(projectRes.body.project.myRole).toBe('VIEWER');
    expect((await invitee.agent.get('/api/invitations')).body.invitations).toHaveLength(0);
  });

  it('declining does not add the user; a new invitation can be sent afterwards', async () => {
    const { owner, invitee, base, project } = await setup();
    const { body } = await owner.agent.post(base).send({ email: invitee.user.email });
    await invitee.agent.post(`/api/invitations/${body.invitation.id}/decline`).expect(200);
    await invitee.agent.get(`/api/projects/${project.id}`).expect(404);
    await owner.agent.post(base).send({ email: invitee.user.email }).expect(201);
  });

  it('cannot respond twice or to somebody else’s invitation', async () => {
    const { owner, invitee, outsider, base } = await setup();
    const { body } = await owner.agent.post(base).send({ email: invitee.user.email });
    const url = `/api/invitations/${body.invitation.id}`;
    await outsider.agent.post(`${url}/accept`).expect(404);
    await invitee.agent.post(`${url}/accept`).expect(200);
    await invitee.agent.post(`${url}/decline`).expect(409);
  });

  it('owner revokes a pending invitation; it can no longer be accepted', async () => {
    const { owner, invitee, base } = await setup();
    const { body } = await owner.agent.post(base).send({ email: invitee.user.email });
    const res = await owner.agent.delete(`${base}/${body.invitation.id}`).expect(200);
    expect(res.body.invitation.status).toBe('REVOKED');
    await invitee.agent.post(`/api/invitations/${body.invitation.id}/accept`).expect(409);
    await owner.agent.delete(`${base}/${body.invitation.id}`).expect(409);
  });

  it('owner of another project cannot revoke this project’s invitation (IDOR)', async () => {
    const { owner, invitee, outsider, base } = await setup();
    const { body } = await owner.agent.post(base).send({ email: invitee.user.email });
    const other = await outsider.agent.post('/api/projects').send({ name: 'Other' });
    await outsider.agent
      .delete(`/api/projects/${other.body.project.id}/invitations/${body.invitation.id}`)
      .expect(404);
  });

  it('lists project invitations for the owner', async () => {
    const { owner, invitee, base } = await setup();
    await owner.agent.post(base).send({ email: invitee.user.email });
    const res = await owner.agent.get(base).expect(200);
    expect(res.body.invitations).toHaveLength(1);
    expect(res.body.invitations[0].invitee.email).toBe(invitee.user.email);
  });
});
