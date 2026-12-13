import { expect, test } from '@playwright/test';
import { PASSWORD, register, watchErrors } from './helpers';

test.describe('critical user journey', () => {
  test('landing page loads with branding', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('');
    await expect(page).toHaveTitle(/CEFR Edge/);
    await expect(page.getByRole('img', { name: 'CEFR Edge' }).first()).toBeVisible();
    await expect(page.getByRole('link', { name: /sign in/i }).or(page.getByRole('button', { name: /sign in/i })).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('register, use the app, sign out and sign in again', async ({ page }) => {
    const errors = watchErrors(page);
    const user = await register(page);

    // Every app page renders without runtime errors
    for (const route of ['speaking', 'exam', 'pronunciation', 'writing', 'cefr', 'progress', 'leaderboard', 'settings', 'dashboard']) {
      await page.goto(`#/${route}`);
      await expect(page.locator('main h1, main h2').first()).toBeVisible();
    }

    // Progress survives a reload (session restored from the saved token)
    await page.reload();
    await expect(page.locator('main')).toBeVisible();
    await expect(page).toHaveURL(/#\/dashboard/);

    // Sign out through settings, then log back in
    await page.goto('#/settings');
    await page.getByRole('button', { name: /sign out/i }).last().click();
    // Sign-out is async (it revokes the refresh token): wait until the session is really gone
    await expect.poll(() => page.evaluate(() => localStorage.getItem('cefr-edge-access'))).toBeNull();
    await expect(page.getByRole('button', { name: /get started/i }).first()).toBeVisible();
    await page.goto('#/login');
    await page.getByLabel('Username or email').fill(user.username);
    await page.getByPlaceholder('••••••••').fill(PASSWORD);
    await page.locator('form button[type=submit]').click();
    await expect(page).toHaveURL(/#\/dashboard/);
    expect(errors).toEqual([]);
  });

  test('login rejects wrong password with a clear message', async ({ page }) => {
    await page.goto('#/login');
    await page.getByLabel('Username or email').fill('nobody-here');
    await page.getByPlaceholder('••••••••').fill('wrong-password');
    await page.locator('form button[type=submit]').click();
    await expect(page.getByText(/invalid username or password/i)).toBeVisible();
    await expect(page).toHaveURL(/#\/login/);
  });

  test('register shows validation errors for weak password and duplicate username', async ({ page }) => {
    const user = await register(page);
    await page.evaluate(() => localStorage.clear()); // drop the session so the register form is reachable
    await page.goto('about:blank');
    await page.goto('#/register');
    await page.getByPlaceholder('aziza', { exact: true }).fill(user.username);
    await page.getByLabel('Email').fill('another@example.com');
    await page.getByPlaceholder('••••••••').fill('12345678');
    await page.locator('form button[type=submit]').click();
    await expect(page.locator('form')).toContainText(/(already exists|too common|entirely numeric|too short)/i);
  });

  test('unauthenticated visitors cannot open app pages', async ({ page }) => {
    await page.goto('#/dashboard');
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await expect(page.locator('aside')).toHaveCount(0);
  });

  test('writing checker evaluates an essay (live AI or labelled demo fallback)', async ({ page }) => {
    await register(page);
    await page.goto('#/writing');
    const essay =
      'Technology has changed education in many important ways. Students can now find information quickly, ' +
      'learn at their own speed and talk to teachers online. However, they must also learn to use these tools wisely.';
    await page.locator('textarea').fill(essay);
    await page.getByRole('button', { name: /analy|check|evaluate/i }).first().click();
    await expect(page.getByText(/grammar/i).first()).toBeVisible({ timeout: 45_000 });
  });

  test('speaking tutor answers a typed message', async ({ page }) => {
    await register(page);
    await page.goto('#/speaking');
    await page.locator('textarea').fill('I like to play football with my friends on weekends.');
    await page.locator('form button[type=submit]').click();
    await expect(page.getByText(/I like to play football/).first()).toBeVisible();
    await expect(page.getByText(/grammar/i).first()).toBeVisible({ timeout: 45_000 });
  });

  test('backend API: protected routes reject anonymous requests', async ({ request }) => {
    for (const path of ['auth/profile/', 'community/progress/', 'community/leaderboard/', 'speaking/mock/history/']) {
      const res = await request.get(`http://localhost:5000/api/v1/${path}`);
      expect(res.status(), path).toBe(401);
    }
  });

  test('sessions saved under the old SpeakUz keys survive the rename', async ({ page }) => {
    await register(page);
    // Pretend this browser still has the pre-rename storage layout
    await page.evaluate(() => {
      for (const k of ['access', 'refresh']) {
        localStorage.setItem(`speakuz-${k}`, localStorage.getItem(`cefr-edge-${k}`)!);
        localStorage.removeItem(`cefr-edge-${k}`);
      }
    });
    await page.reload();
    await expect(page).toHaveURL(/#\/dashboard/);
    await expect(page.locator('aside')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('speakuz-access'))).toBeNull();
    expect(await page.evaluate(() => localStorage.getItem('cefr-edge-access'))).toBeTruthy();
  });
});
