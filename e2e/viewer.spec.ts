import { expect, test } from '@playwright/test';
import { login } from './helpers';

// Seeded demo account (see README → Demo accounts).
test('a viewer can read the board but cannot edit anything', async ({ browser }) => {
  const page = await login(browser, 'viewer@demo.dev', 'Demo1234!');
  await page.getByRole('link', { name: 'Website Redesign' }).click();

  await expect(page.locator('.task-card').first()).toBeVisible();
  await expect(page.getByText('You have view-only access.')).toBeVisible();
  await expect(page.getByRole('button', { name: '+ Add a task' })).toHaveCount(0);
  await expect(page.getByPlaceholder('+ Add column')).toHaveCount(0);
  await expect(page.locator('.column__drag')).toHaveCount(0);

  // Task modal is read-only: disabled fields, no save / delete / comment form.
  await page.locator('.task-card').first().click();
  await expect(page.getByLabel('Title')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Delete task' })).toHaveCount(0);
  await expect(page.getByLabel('Write a comment')).toHaveCount(0);

  // Even a hand-crafted request is rejected by the API.
  const projectId = page.url().split('/projects/')[1]!.split('/')[0]!;
  const taskId = page.url().split('/tasks/')[1]!;
  const res = await page.request.patch(`/api/projects/${projectId}/tasks/${taskId}`, {
    data: { version: 1, title: 'hacked' },
    headers: { Origin: 'http://localhost:5173' },
  });
  expect(res.status()).toBe(403);
});
