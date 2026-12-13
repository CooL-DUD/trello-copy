import { expect, type Browser, type Page } from '@playwright/test';

export const PASSWORD = 'Passw0rd!e2e';

export async function register(browser: Browser, name: string) {
  const email = `${name.toLowerCase()}.${Date.now()}@e2e.test`;
  const page = await (await browser.newContext()).newPage();
  await page.goto('/register');
  await page.getByLabel('Name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Confirm password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page).toHaveURL(/\/projects$/);
  return { page, email };
}

export async function login(browser: Browser, email: string, password: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/projects$/);
  return page;
}

/** Real mouse drag (SortableJS needs intermediate pointer moves). */
export async function dragTo(page: Page, source: string, target: string) {
  const from = await page.locator(source).boundingBox();
  const to = await page.locator(target).boundingBox();
  if (!from || !to) throw new Error('drag elements not visible');
  await page.mouse.move(from.x + 20, from.y + 10);
  await page.mouse.down();
  await page.mouse.move(from.x + 50, from.y + 30, { steps: 5 });
  await page.mouse.move(to.x + 40, to.y + 10, { steps: 15 });
  await page.mouse.up();
}
