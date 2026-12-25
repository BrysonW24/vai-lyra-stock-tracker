import type { Page } from '@playwright/test';
import { expect, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * The goal question in setup, for an account that has not set up yet, in Chromium and in WebKit. It is asked after
 * what you own and before alerts, and the bar says Optional. Pictures land in signed-in-pictures/goal-in-setup.
 */
test.use({ hasTouch: true });

/** What a person could not read or press: sideways scroll, and any press area under 44. */
const faults = (page: Page) => page.evaluate(() => {
  const area = (thing: Element, side: 'width' | 'height') => Math.max(thing.getBoundingClientRect()[side], parseFloat(getComputedStyle(thing, '::after')[side]) || 0);
  return {
    sideways: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    small: [...document.querySelectorAll('main button, main a')].filter((thing) => area(thing, 'height') < 43.5).map((thing) => thing.textContent),
  };
});

const bar = (page: Page) => page.getByRole('progressbar', { name: 'Question' });
/** Every question before the goal is skipped. Skip is drawn before it works, so it is pressed until the goal opens. */
async function toTheGoal(page: Page) {
  await signIn(page, reader('starting-reader@example.test'));
  await page.goto('/onboarding');
  await expect(bar(page)).toBeVisible();
  await expect(async () => {
    if ((await bar(page).getAttribute('aria-valuetext')) !== 'Optional') await page.getByRole('button', { name: 'Skip', exact: true }).click({ timeout: 2_000 });
    await expect(bar(page)).toHaveAttribute('aria-valuetext', 'Optional', { timeout: 1_000 });
  }).toPass({ timeout: 60_000 });
  await expect(page.getByRole('heading', { name: /Your goal/ })).toBeVisible();
}
const shot = async (page: Page, name: string, project: string, width: number) => {
  expect(await faults(page), `${name} at ${width}`).toEqual({ sideways: 0, small: [] });
  await page.screenshot({ path: `signed-in-pictures/goal-in-setup/${name}-${project}-${width}.png`, fullPage: true });
};

for (const width of [320, 375, 430, 1280]) {
  test(`setup asks an account about its goal before alerts at ${width}`, async ({ page }, { project }) => {
    await page.setViewportSize({ width, height: 800 });
    await toTheGoal(page);
    // The boxes are there, with nothing typed. This account has no currency saved, so that is asked first.
    await expect(page.getByLabel('Target')).toBeVisible();
    await expect(page.getByLabel('Target')).toHaveValue('');
    await expect(page.getByRole('group', { name: 'Your currency' })).toBeVisible();
    await shot(page, 'goal-question', project.name, width);

    // Skip leaves it for later and goes on to alerts.
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Do you want alerts\?/ })).toBeVisible();
  });
}

for (const width of [320, 1280]) {
  test(`setup shows a goal the account already has at ${width}`, async ({ page }, { project }) => {
    await page.setViewportSize({ width, height: 800 });
    // The stand-in keeps no goal, limit or currency, so the account's answers are made up here.
    const answers = (body: unknown) => ({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
    await page.route(/\/api\/account\/goal\/road$/, (route) => route.fulfill(answers({ ok: true, road: { status: 'nothing', lines: ['Sample: nothing to draw for this goal.'], button: 'Change your goal' } })));
    await page.route(/\/api\/account\/goal$/, (route) => route.fulfill(answers({ ok: true, goal: { kind: 'amount', targetValue: 120000, targetDate: '2034-12-31', startAmount: 40000, startDate: '2026-12-25', monthlyAddition: 400, currency: 'AUD', additionDay: 25 } })));
    await page.route(/\/api\/account\/fall-limit$/, (route) => route.fulfill(answers({ ok: true, limitPct: 25 })));
    await page.route(/\/api\/account$/, (route) => (route.request().method() === 'GET' ? route.fulfill(answers({ account: { profile: { base_currency: 'AUD' } } })) : route.continue()));
    await toTheGoal(page);
    await expect(page.getByText('Goal saved')).toBeVisible();
    await expect(page.getByText('Sample: nothing to draw for this goal.')).toBeVisible();
    await shot(page, 'goal-saved', project.name, width);
    // Change it opens the boxes on the saved answers.
    await page.getByRole('button', { name: 'Change it' }).click();
    await expect(page.getByLabel('By', { exact: true })).toHaveValue('Dec 2034');
  });
}
