import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'Passw0rd!123-e2e';

export function uniqueUser() {
  const id = `e2e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return { username: id, email: `${id}@example.com`, name: 'E2E Tester' };
}

/** Collect console errors and uncaught page errors so a test can assert there were none. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const text = m.text();
    // Expected while exercising error paths (4xx responses) or when Google fonts are blocked
    if (/Failed to load resource: the server responded with a status of 4\d\d/.test(text)) return;
    if (/fonts\.g(oogleapis|static)/.test(text)) return;
    errors.push(`console: ${text}`);
  });
  return errors;
}

export async function register(page: Page, user = uniqueUser()) {
  await page.goto('#/register');
  await page.getByPlaceholder('Aziza Karimova').fill(user.name);
  await page.getByPlaceholder('aziza', { exact: true }).fill(user.username);
  await page.getByLabel('Email').fill(user.email);
  await page.getByPlaceholder('••••••••').fill(PASSWORD);
  await page.getByRole('button', { name: /create|sign up|register/i }).last().click();
  await expect(page.getByRole('heading', { name: /dashboard|welcome|hello|good/i }).first()).toBeVisible();
  return user;
}
