import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { register, watchErrors } from './helpers';

const MOCK = 'backend/apps/levels/mock_content/successors-mock-8';
// The real mock: its questions and the answer key from the source PDF (the UI never reveals the key).
const EXAM = JSON.parse(readFileSync(`${MOCK}/exam.json`, 'utf8'));
const KEY: Record<'listening' | 'reading', Record<string, string[]>> = JSON.parse(readFileSync(`${MOCK}/answer_key.json`, 'utf8'));

interface Q { n: number; type: 'mc' | 'gap' | 'match' }
interface P { id: string; questions: Q[] }

/** Fill in the open Reading paper answering exactly `correct` questions correctly, then submit it. */
async function takeReading(page: Page, correct: number) {
  const parts: P[] = EXAM.reading.parts;
  await expect(page.getByRole('button', { name: /^Part 1/ })).toBeVisible(); // the paper has opened
  for (const [pi, part] of parts.entries()) {
    await page.getByRole('button', { name: new RegExp(`^Part ${pi + 1}\\b`) }).click();
    for (const q of part.questions) {
      const right = KEY.reading[String(q.n)][0];
      const wrong = q.n <= correct ? right : q.type === 'gap' ? 'zzz' : right === 'A' ? 'B' : 'A';
      const value = q.n <= correct ? right : wrong;
      if (q.type === 'gap') await page.getByLabel(`Question ${q.n}`, { exact: true }).fill(value);
      else if (q.type === 'match') await page.getByLabel(`Question ${q.n}`, { exact: true }).selectOption(value);
      else await page.getByRole('radiogroup', { name: `Question ${q.n}` }).getByRole('radio', { name: new RegExp(`^${value}\\b`) }).click();
    }
  }
  await page.getByRole('button', { name: /^Submit Reading/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Submit' }).click();
}

const card = (page: Page, skill: string) => page.getByTestId(`skill-${skill}`);

test.describe('level progression: four-skill mock exam', () => {
  test('shows the four skills with their own pass marks, none passed yet', async ({ page }) => {
    const errors = watchErrors(page);
    await register(page);
    await page.goto('#/levels');
    await expect(page.getByText('Level 1', { exact: false }).first()).toBeVisible();
    for (const skill of ['listening', 'reading', 'writing', 'speaking']) await expect(card(page, skill)).toBeVisible();
    await expect(card(page, 'listening')).toContainText('pass mark 15/35');
    await expect(card(page, 'writing')).toContainText('pass mark 40/100');
    await expect(page.getByTestId('skills-passed')).toContainText('0/4');
    expect(errors).toEqual([]);
  });

  test('Reading is marked per skill: fail at 14/35, retake and pass at 15/35, level stays locked until all four pass', async ({ page }) => {
    const errors = watchErrors(page);
    await register(page);
    await page.goto('#/levels');

    await card(page, 'reading').getByRole('button', { name: /start reading/i }).click();
    await takeReading(page, 14);
    await expect(page.getByRole('heading', { name: /Reading: not passed yet/ })).toBeVisible();
    await expect(page.getByTestId('skill-score')).toHaveText('14/35');
    await expect(page.getByText('Correct answers are shown after you pass')).toBeVisible();

    await page.getByRole('button', { name: /retake reading/i }).click();
    await takeReading(page, 15);
    await expect(page.getByRole('heading', { name: /Reading: passed/ })).toBeVisible();
    await expect(page.getByTestId('skill-score')).toHaveText('15/35');
    await expect(page.getByText(/correct:/).first()).toBeVisible(); // answers are revealed after passing

    await page.getByRole('button', { name: 'Back to level path' }).click();
    await expect(card(page, 'reading')).toHaveAttribute('data-state', 'passed');
    await expect(page.getByTestId('skills-passed')).toContainText('1/4');
    // three skills are still missing: no next level
    await expect(page.getByText('Level 1', { exact: false }).first()).toBeVisible();
    await expect(page.getByText('Level 2 unlocked')).toHaveCount(0);

    await page.reload(); // the results survive a reload
    await expect(card(page, 'reading')).toHaveAttribute('data-state', 'passed');
    expect(errors).toEqual([]);
  });

  test('an unfinished skill can be resumed with the answers kept after a reload', async ({ page }) => {
    await register(page);
    await page.goto('#/levels');
    await card(page, 'reading').getByRole('button', { name: /start reading/i }).click();
    await page.getByLabel('Question 1', { exact: true }).fill('school');
    await page.reload();
    await card(page, 'reading').getByRole('button', { name: /resume reading/i }).click();
    await expect(page.getByLabel('Question 1', { exact: true })).toHaveValue('school');
  });

  test('Listening depends on the recordings being installed on the server', async ({ page, request }) => {
    await register(page);
    const token = await page.evaluate(() => localStorage.getItem('cefr-edge-access'));
    const me = await (await request.get('http://localhost:5000/api/v1/levels/me/', { headers: { Authorization: `Bearer ${token}` } })).json();
    await page.goto('#/levels');
    const start = card(page, 'listening').getByRole('button', { name: /start listening/i });
    if (me.mock.listeningAvailable) {
      await expect(start).toBeEnabled();
    } else {
      await expect(start).toBeDisabled();
      await expect(card(page, 'listening')).toContainText('recordings');
    }
  });

  test('Writing is submitted for AI marking; if the AI is unavailable the answer is kept', async ({ page }) => {
    await register(page);
    await page.goto('#/levels');
    await card(page, 'writing').getByRole('button', { name: /start writing/i }).click();
    const essay = 'I think the workshop is a very good idea because it helps colleagues to work together and communicate clearly every day. ';
    for (const [i, title] of ['Task 1.1', 'Task 1.2', 'Part 2 · Essay'].entries()) {
      await page.getByRole('tab', { name: new RegExp(title) }).click();
      await page.getByLabel(`${title} answer`).fill(essay.repeat(i + 1));
    }
    await page.getByRole('button', { name: 'Finish Writing' }).click();
    await page.getByRole('dialog').getByRole('button', { name: /Submit for marking/ }).click();
    // Either the AI marks it (key configured) or the answer is saved for later marking (demo mode)
    await expect(page.getByRole('heading', { name: /Writing: (passed|not passed yet)|Your Writing is saved/ })).toBeVisible({ timeout: 150_000 });
  });

  test('Speaking opens with the real prompts and a recorder', async ({ page }) => {
    await register(page);
    await page.goto('#/levels');
    await card(page, 'speaking').getByRole('button', { name: /start speaking/i }).click();
    await expect(page.getByText('What is an interesting place in your hometown?')).toBeVisible();
    await expect(page.getByRole('button', { name: /start recording/i })).toBeVisible();
    await page.getByRole('button', { name: /^Next/ }).click();
    await expect(page.getByText('What do you do at the weekends?')).toBeVisible();
  });

  test.describe('with a (fake) microphone', () => {
    test.use({ permissions: ['microphone'] }); // the fake microphone itself is configured in playwright.config.ts

    test('Speaking: record answers in the browser, upload them and get marked (or saved if the AI is unavailable)', async ({ page }) => {
      await register(page);
      await page.goto('#/levels');
      await card(page, 'speaking').getByRole('button', { name: /start speaking/i }).click();
      for (let i = 0; i < 2; i++) {
        await page.getByRole('button', { name: /start recording/i }).click();
        await expect(page.getByRole('status')).toContainText('Recording');
        await page.waitForTimeout(1500);
        await page.getByRole('button', { name: /^Stop/ }).click();
        await expect(page.getByLabel('Your recording')).toBeVisible();
        await page.getByRole('button', { name: /^Next/ }).click();
      }
      for (let i = 2; i < 7; i++) await page.getByRole('button', { name: /^Next/ }).click();
      await page.getByRole('button', { name: 'Finish Speaking' }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toContainText('6 questions have no recording');
      await dialog.getByRole('button', { name: /Submit for marking/ }).click();
      await expect(page.getByRole('heading', { name: /Speaking: (passed|not passed yet)|Your Speaking is saved/ })).toBeVisible({ timeout: 200_000 });
    });
  });

  test('the API refuses the old quiz, unknown skills and anonymous callers', async ({ page, request }) => {
    await register(page);
    const token = await page.evaluate(() => localStorage.getItem('cefr-edge-access'));
    const auth = { Authorization: `Bearer ${token}` };
    expect((await request.post('http://localhost:5000/api/v1/levels/exam/start/', { headers: auth, data: { level: 3 } })).status()).toBe(404);
    expect((await request.post('http://localhost:5000/api/v1/levels/mock/skills/grammar/start/', { headers: auth, data: {} })).status()).toBe(404);
    expect((await request.post('http://localhost:5000/api/v1/levels/mock/skills/reading/start/', { data: {} })).status()).toBe(401);
    // submitting a skill that was never started
    expect((await request.post('http://localhost:5000/api/v1/levels/mock/skills/reading/submit/', { headers: auth, data: { answers: {}, score: 35 } })).status()).toBe(404);
  });

  test('level path fits on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await register(page);
    await page.goto('#/levels');
    await expect(card(page, 'reading')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    await card(page, 'reading').getByRole('button', { name: /start reading/i }).click();
    await expect(page.getByLabel('Question 1', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  });
});
