import { expect, test, type Page } from '@playwright/test';
import { register } from './helpers';

const WIDTHS = [
  { name: 'desktop-1920', width: 1920, height: 1080 },
  { name: 'laptop-1366', width: 1366, height: 768 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-390', width: 390, height: 844 },
  { name: 'small-320', width: 320, height: 640 },
];

async function overflow(page: Page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const root = document.documentElement.scrollWidth - vw;
    const main = document.querySelector('main');
    const inner = main ? main.scrollWidth - main.clientWidth : 0;
    // Elements that stick out past the viewport (ignoring things inside horizontal scrollers)
    const offenders: string[] = [];
    document.querySelectorAll<HTMLElement>('body *').forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.right <= vw + 1) return;
      for (let p: HTMLElement | null = el.parentElement; p; p = p.parentElement) {
        const ox = getComputedStyle(p).overflowX;
        if (ox === 'auto' || ox === 'scroll' || ox === 'hidden') return;
      }
      offenders.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)} right=${Math.round(r.right)}`);
    });
    return { root, inner, offenders: offenders.slice(0, 5) };
  });
}

for (const vp of WIDTHS) {
  test.describe(vp.name, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('public pages do not overflow', async ({ page }) => {
      for (const route of ['', '#/login', '#/register']) {
        await page.goto(route);
        await page.waitForLoadState('networkidle');
        const o = await overflow(page);
        expect(o, `${vp.name} ${route || 'landing'}`).toMatchObject({ root: 0, offenders: [] });
      }
    });

    test('app pages do not overflow', async ({ page }) => {
      await register(page);
      for (const route of ['dashboard', 'speaking', 'exam', 'pronunciation', 'writing', 'cefr', 'progress', 'levels', 'leaderboard', 'settings', 'grammar', 'grammar/a1-to-be', 'grammar/c2-distancing-hedging']) {
        await page.goto(`#/${route}`);
        await page.waitForLoadState('networkidle');
        const o = await overflow(page);
        expect(o, `${vp.name} #/${route}`).toMatchObject({ root: 0, inner: 0, offenders: [] });
      }
      // Grammar Academy's other tabs (the tab row itself must fit, too)
      await page.goto('#/grammar');
      for (const tab of ['For speaking', 'My progress']) {
        await page.getByRole('tab', { name: tab }).click();
        await page.waitForTimeout(300);
        const o = await overflow(page);
        expect(o, `${vp.name} #/grammar tab ${tab}`).toMatchObject({ root: 0, inner: 0, offenders: [] });
      }
      if (vp.width < 1024) {
        await page.getByRole('button', { name: 'Open menu' }).click();
        await expect(page.getByRole('button', { name: 'Close menu' })).toBeVisible();
      }
    });
  });
}
