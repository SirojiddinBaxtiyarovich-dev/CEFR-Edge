import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { register, watchErrors } from './helpers';

// The Grammar Academy learning flow: browse → search → open a lesson → practice →
// final assessment → completion recorded on the progress dashboard.

type Ex = { id: string; type: string; [k: string]: unknown };
type Lesson = { meta: { id: string; title: string } };
type Exercises = { practice: Ex[]; assessment: Ex[] };

const LESSON_ID = 'a1-to-be';
const lesson: Lesson = JSON.parse(readFileSync(new URL(`../src/grammar/content/a1/${LESSON_ID}.json`, import.meta.url), 'utf8'));
// The answers live only on the server; the test reads them from its seed file
const exercises: Exercises = JSON.parse(readFileSync(new URL(`../backend/apps/grammar/content/a1/${LESSON_ID}.json`, import.meta.url), 'utf8'));

/** Give the right answer to one exercise rendered inside `box`. */
async function answer(box: Locator, ex: Ex) {
  if (ex.type === 'mc') {
    const opt = (ex.options as { text: string }[])[ex.answer as number].text;
    await box.getByRole('button', { name: new RegExp(`^[A-D]\\s*${escape(opt)}$`) }).click();
  } else if (ex.type === 'error') {
    const parts = ex.parts as string[];
    // Click the n-th part by position (parts may repeat)
    await box.getByRole('button', { name: parts[ex.wrong as number], exact: true }).nth(parts.slice(0, ex.wrong as number).filter((p) => p === parts[ex.wrong as number]).length).click();
  } else if (ex.type === 'order') {
    for (const w of ex.words as string[]) {
      await box.getByRole('button', { name: w, exact: true, disabled: false }).filter({ hasNotText: /^$/ }).last().click();
    }
  } else {
    await box.getByLabel('Your answer').fill((ex.answers as string[])[0]);
  }
}

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function openLessonFromSearch(page: Page) {
  await page.goto('#/grammar');
  await expect(page.getByRole('heading', { name: 'Grammar Academy' })).toBeVisible();
  await page.getByLabel('Search grammar topics').fill('to be');
  await page.getByRole('button', { name: new RegExp(escape(lesson.meta.title)) }).first().click();
  await expect(page).toHaveURL(new RegExp(`#/grammar/${LESSON_ID}$`));
  await expect(page.getByRole('heading', { name: lesson.meta.title }).first()).toBeVisible();
}

test('signed-in learner completes a grammar lesson and sees it on the dashboard', async ({ page }) => {
  const errors = watchErrors(page);
  await register(page);
  await openLessonFromSearch(page);

  // Every lesson part is on the page
  for (const title of ['Introduction', "Tushuntirish (o'zbekcha)", 'Grammar rules', 'Formulas & structures', 'Examples', 'Common mistakes', 'Practice', 'Final assessment']) {
    await expect(page.getByRole('heading', { name: new RegExp(`^\\d+\\.\\s*${escape(title)}$`) })).toBeVisible();
  }

  // Practice: a wrong answer explains why, a right answer is confirmed
  const practice = page.locator('#g-practice');
  const gap = exercises.practice.find((e) => e.type === 'gap')!;
  const gapBox = practice.locator(`[data-exercise="${gap.id}"]`);
  await gapBox.getByLabel('Your answer').fill('zzz');
  await gapBox.getByRole('button', { name: 'Check' }).click();
  await expect(gapBox.getByText('Correct:')).toBeVisible();
  await expect(gapBox.getByText(/Qoida:/)).toBeVisible();
  await gapBox.getByRole('button', { name: 'Try again' }).click();
  await answer(gapBox, gap);
  await gapBox.getByRole('button', { name: 'Check' }).click();
  await expect(gapBox.getByText('Correct!')).toBeVisible();

  // Final assessment, all answers right
  const section = page.locator('#g-assessment');
  await section.getByRole('button', { name: /Start the assessment/ }).click();
  for (const [i, ex] of exercises.assessment.entries()) {
    await expect(section.getByText(`Question ${i + 1} of ${exercises.assessment.length}`)).toBeVisible();
    await answer(section, ex);
    if (i < exercises.assessment.length - 1) await section.getByRole('button', { name: 'Next' }).click();
  }
  await section.getByRole('button', { name: 'Finish' }).click();
  await expect(section.getByText('100%')).toBeVisible();
  await expect(section.getByText('Lesson completed! 🎉')).toBeVisible();

  // Progress is saved on the server: it survives a reload and shows on the dashboard
  await page.goto('#/grammar');
  await page.reload();
  await page.getByRole('tab', { name: 'My progress' }).click();
  await expect(page.getByText('Lessons completed')).toBeVisible();
  await expect(page.getByText(/^1\/\d+$/)).toBeVisible();
  await expect(page.getByText(lesson.meta.title).first()).toBeVisible();
  await expect(page.getByText('Final assessment passed: 100%')).toBeVisible();

  expect(errors).toEqual([]);
});

test('a failed assessment marks the topic to improve', async ({ page }) => {
  const errors = watchErrors(page);
  await register(page);
  await openLessonFromSearch(page);

  const section = page.locator('#g-assessment');
  await section.getByRole('button', { name: /Start the assessment/ }).click();
  for (const [i, ex] of exercises.assessment.entries()) {
    // Wrong typed answers; for tap-type questions, still answer (correctly) so Finish is enabled
    if (['gap', 'correct', 'build', 'translate'].includes(ex.type)) await section.getByLabel('Your answer').fill('wrong answer');
    else await answer(section, ex);
    if (i < exercises.assessment.length - 1) await section.getByRole('button', { name: 'Next' }).click();
  }
  await section.getByRole('button', { name: 'Finish' }).click();
  await expect(section.getByText(/Not yet — you need 70%/)).toBeVisible();
  // A failed attempt shows the score per question type, never the answers
  await expect(section.getByText('Your score by question type')).toBeVisible();
  await expect(section.getByText('Correct:')).toHaveCount(0);

  await page.goto('#/grammar');
  await page.getByRole('tab', { name: 'My progress' }).click();
  await expect(page.getByText('Topics to improve')).toBeVisible();
  await expect(page.getByText(lesson.meta.title).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('"For speaking" track lists the speaking essentials in order and opens a lesson', async ({ page }) => {
  const errors = watchErrors(page);
  const track = JSON.parse(readFileSync(new URL('../src/grammar/tracks/speaking.json', import.meta.url), 'utf8')) as {
    stages: { title: string; steps: { lessonId: string; phrases: { en: string }[] }[] }[];
  };
  const steps = track.stages.flatMap((s) => s.steps);
  await register(page);
  await page.goto('#/grammar');
  await page.getByRole('tab', { name: 'For speaking' }).click();
  await expect(page.getByRole('heading', { name: 'Grammar for speaking' })).toBeVisible();
  await expect(page.getByText(`0 of ${steps.length} topics completed`)).toBeVisible();
  for (const stage of track.stages) await expect(page.getByRole('heading', { name: new RegExp(escape(stage.title)) })).toBeVisible();
  // Steps appear in the track's order, each with its phrases
  const order = await page.locator('[data-step]').evaluateAll((els) => els.map((e) => e.getAttribute('data-step')));
  expect(order).toEqual(steps.map((s) => s.lessonId));
  await expect(page.getByText(steps[0].phrases[0].en)).toBeVisible();

  // Open the first topic, come back: the tab is remembered and the topic is in progress
  await page.locator(`[data-step="${steps[0].lessonId}"]`).getByRole('button', { name: 'Start lesson' }).click();
  await expect(page).toHaveURL(new RegExp(`#/grammar/${steps[0].lessonId}$`));
  await page.getByRole('button', { name: /Academy/ }).first().click();
  await expect(page.getByRole('tab', { name: 'For speaking' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator(`[data-step="${steps[0].lessonId}"]`).getByText('In progress')).toBeVisible();

  // The speaking tutor is one click away
  await page.locator(`[data-step="${steps[0].lessonId}"]`).getByRole('button', { name: /Practise with AI Speaking Tutor/ }).click();
  await expect(page).toHaveURL(/#\/speaking$/);
  expect(errors).toEqual([]);
});
