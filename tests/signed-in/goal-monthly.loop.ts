import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, expectNoCrash, test } from '../e2e/support';
import { signIn, startAgain, started } from './loop-page';

/**
 * Pictures of the monthly goal check-in (goal-monthly-v3.html), on the loop's fixed day, Thu 24 Dec 2026 in Sydney:
 * the question on Home and at the top of Your goal, a different amount in the list, the Clear sheet, and the goal
 * card in amber and in red, with each of its two ways of saying whose fall it is.
 *
 * Five made-up readers (goal-monthly-rows.json), each adding 500 on the 23rd. The three with shares keep US dollars,
 * as their shares are in US dollars: the fixed day has no exchange rate file to read, and a card that needed one would
 * rightly draw no colour. Their shares are made-up names with
 * made-up prices (fixed-day.cjs): AMBQ fell for the past month only, REDQ fell all year. Nothing is answered for the
 * app here: each page reads its rows from the stand-in and its prices from the fixed day, as the other loop tests do.
 * The stand-in keeps no answer, so no test presses one. Pictures: signed-in-pictures/loop-pages/<engine>/goal-monthly.
 */
type SampleUser = { id: string; email: string };
const { users: [ASKING, MONTHS, AMBER, RED, SOLD] } = JSON.parse(readFileSync(join(__dirname, 'goal-monthly-rows.json'), 'utf8')) as { users: [SampleUser, SampleUser, SampleUser, SampleUser, SampleUser] };

const homeCard = (page: Page) => page.locator('[data-home-widgets] [data-widget="goal-cockpit"]');

/** The part in view at 320 and 375, as the page stands. */
async function pictures(page: Page, info: TestInfo, name: string, part?: Locator) {
  const before = page.viewportSize()!;
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 812 });
    if (part) await part.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `signed-in-pictures/loop-pages/${info.project.name}/goal-monthly/${name}-${width}.png`, animations: 'disabled' });
  }
  await page.setViewportSize(before);
}

/** Home, opened until its goal card has its colour: a first read slower than Home waits for draws none, as it should. */
async function homeWithColour(page: Page, kind: 'caution' | 'trouble'): Promise<Locator> {
  const note = homeCard(page).locator(`[data-goal-colour="${kind}"]`);
  await expect(async () => {
    await page.goto('/');
    await expect(note).toBeVisible({ timeout: 5_000 });
  }).toPass({ timeout: 60_000 });
  return note;
}

test.beforeEach(startAgain);

for (const theme of ['light', 'dark'] as const) {
  const enter = async (page: Page, user: SampleUser) => {
    await page.addInitScript((chosen) => window.localStorage.setItem('lyra-theme', chosen), theme);
    await signIn(page, user);
  };

  test(`monthly check-in: the question on Home and at the top of Your goal, in ${theme}`, async ({ page }, info) => {
    await enter(page, ASKING);
    await page.goto('/');
    const card = homeCard(page);
    await expect(card.getByText('The 23rd has passed.')).toBeVisible();
    await expect(card.getByText('Did you add it?')).toBeVisible();
    await expect(card.getByRole('button', { name: 'I did add it' })).toBeVisible();
    await pictures(page, info, `question-home-${theme}`, card.getByRole('button', { name: 'Had to skip the month' }));

    await page.goto('/goal');
    await expect(page.getByText('Did you add it?').first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'I did add it' }).first()).toBeVisible();
    await pictures(page, info, `question-your-goal-${theme}`);
    await expectNoCrash(page);
  });

  test(`monthly check-in: a different amount in the list, and the Clear sheet, in ${theme}`, async ({ page }, info) => {
    await enter(page, MONTHS);
    await page.goto('/goal');
    const said = page.getByRole('region', { name: 'What you said' });
    await expect(said).toContainText('December');
    await expect(said).toContainText('A$350');
    await pictures(page, info, `months-list-${theme}`, said);

    const clear = page.getByRole('button', { name: 'Clear these months' });
    await started(clear);
    await clear.click();
    const sheet = page.getByRole('dialog', { name: 'Clear these months?' });
    await expect(sheet).toContainText('December stays as Not answered, so Lyra does not ask again.');
    await expect(sheet).toContainText('Where your path started before goes too.');
    await pictures(page, info, `clear-sheet-${theme}`);
    await expectNoCrash(page);
  });

  test(`monthly check-in: the amber card and what amber means, in ${theme}`, async ({ page }, info) => {
    await enter(page, AMBER);
    const note = await homeWithColour(page, 'caution');
    await expect(note).toContainText('The shares you hold today have fallen');
    await expect(note).toContainText('AMBQ took off');
    await pictures(page, info, `amber-card-${theme}`, note);

    const meaning = note.getByRole('button', { name: 'What amber means' });
    await started(meaning);
    await meaning.click();
    await expect(page.getByText('Shares sold in these months count up to the day they were sold, where Lyra has the sale saved.')).toBeVisible();
    await pictures(page, info, `amber-meaning-${theme}`, page.getByText('Shares sold in these months count up to the day they were sold, where Lyra has the sale saved.'));
    await expectNoCrash(page);
  });

  test(`monthly check-in: the red card, the shares held today, in ${theme}`, async ({ page }, info) => {
    await enter(page, RED);
    const note = await homeWithColour(page, 'trouble');
    await expect(note).toContainText('The shares you hold today have fallen');
    await expect(note).toContainText('The shares you hold today fell more than 1% for the third month in a row.');
    await pictures(page, info, `red-card-${theme}`, note);
    await expectNoCrash(page);
  });

  test(`monthly check-in: the red card with a share that was sold, in ${theme}`, async ({ page }, info) => {
    await enter(page, SOLD);
    const note = await homeWithColour(page, 'trouble');
    await expect(note).toContainText('Your shares, with what you sold, have fallen');
    await expect(note).toContainText('Your shares, with what you sold, fell more than 1% for the third month in a row.');
    await expect(note).toContainText('REDQ took off');
    await pictures(page, info, `red-with-sold-card-${theme}`, note);
    await expectNoCrash(page);
  });
}
