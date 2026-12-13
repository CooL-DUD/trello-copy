import { expect, test } from '@playwright/test';
import { dragTo, register } from './helpers';

test('register → project → invite → accept → task → drag & drop → comment', async ({ browser }) => {
  const alice = await register(browser, 'Alice');
  const bob = await register(browser, 'Bob');

  // Alice creates a project and lands on its board with default columns.
  await alice.page.getByRole('button', { name: '+ New project' }).click();
  await alice.page.getByLabel('Name').fill('E2E Launch');
  await alice.page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(alice.page.getByRole('heading', { name: 'E2E Launch' })).toBeVisible();
  await expect(alice.page.locator('.column__title')).toHaveText([
    'To Do',
    'In Progress',
    'Done done',
  ]);

  // Alice invites Bob by email; Bob gets it in real time (bell badge) and accepts.
  await alice.page.getByRole('link', { name: 'Settings & members' }).click();
  await alice.page.getByPlaceholder('colleague@example.com').fill(bob.email);
  await alice.page.getByRole('button', { name: 'Invite' }).click();
  await expect(alice.page.getByText(bob.email)).toBeVisible();
  await expect(bob.page.locator('.bell__badge')).toHaveText('1');
  await bob.page.getByRole('link', { name: /Invitations/ }).click();
  await bob.page.getByRole('button', { name: 'Accept' }).click();
  await expect(bob.page.getByRole('heading', { name: 'E2E Launch' })).toBeVisible();

  // Alice creates a task on the board; Bob sees it live.
  await alice.page.getByRole('link', { name: 'Board' }).click();
  await alice.page.locator('.column').first().getByRole('button', { name: '+ Add a task' }).click();
  await alice.page.getByLabel('Task title').fill('Ship the MVP');
  await alice.page.keyboard.press('Enter');
  await expect(bob.page.getByText('Ship the MVP')).toBeVisible();

  // Alice drags it to "In Progress"; the move persists after reload and reaches Bob.
  await dragTo(alice.page, '.column >> nth=0 >> .task-card', '.column >> nth=1 >> .column__tasks');
  await expect(alice.page.locator('.column').nth(1).getByText('Ship the MVP')).toBeVisible();
  await expect(bob.page.locator('.column').nth(1).getByText('Ship the MVP')).toBeVisible();
  await alice.page.reload();
  await expect(alice.page.locator('.column').nth(1).getByText('Ship the MVP')).toBeVisible();

  // Bob comments; the comment and the history are visible to Alice.
  await bob.page.getByText('Ship the MVP').click();
  await bob.page.getByLabel('Write a comment').fill('Starting today!');
  await bob.page.getByRole('button', { name: 'Comment', exact: true }).click();
  await expect(bob.page.locator('.comment__body')).toHaveText('Starting today!');

  await alice.page.getByText('Ship the MVP').click();
  await expect(alice.page.locator('.comment__body')).toHaveText('Starting today!');
  await expect(alice.page.locator('.activity')).toContainText('moved it from To Do to In Progress');
});
