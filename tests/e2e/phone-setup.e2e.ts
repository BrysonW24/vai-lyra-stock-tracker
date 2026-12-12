import type { Page } from '@playwright/test';
import { CONTROL_FLOOR_PX, measureMobile, TAP_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { expect, stubTickerLookup, test } from './support';

/**
 * Phone guard for setup: a newcomer walks every step at 375px, and no step scrolls sideways, sets
 * text under 11px or draws a control under 28px. The steps mirror journeys.e2e.ts.
 */
test.use({ viewport: { width: 375, height: 812 } });

async function fits(page: Page, step: string) {
  await page.waitForTimeout(700); // let the step finish sliding in
  const found = await page.evaluate(measureMobile, {
    textFloor: 11,
    tapFloor: TAP_FLOOR_PX,
    controlFloor: CONTROL_FLOOR_PX,
    bodyFloor: 14,
  });
  expect.soft(found.overflow, `${step}: sideways scroll ${found.wide.join(' | ')}`).toBeLessThanOrEqual(0);
  expect.soft(found.small, `${step}: text under 11px`).toEqual([]);
  expect.soft(found.short, `${step}: controls drawn under 28px`).toEqual([]);
}

test('phone fit: every setup step for a newcomer', async ({ page }) => {
  test.setTimeout(180_000);
  await stubTickerLookup(page);

  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome/);
  await page.getByRole('link', { name: 'Enter my console' }).first().click();
  await expect(page).toHaveURL(/\/onboarding/);

  // The new step comes first in the page, so take the first match (see journeys.e2e.ts).
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: typeof name === 'string' }).first();
  const heading = (name: RegExp) => expect(page.getByRole('heading', { name }).first()).toBeVisible();

  // Rows 514, 523, 451: setup opens on the first question. No splash, tour or path picker.
  await button('Yes, I have traded before').click();
  for (const answer of ['Intermediate', 'Long-term investor', 'Grow my portfolio', 'Weekly', 'Balanced']) {
    await button(answer).click();
  }
  await fits(page, 'experience');
  await button('Continue').click();
  await heading(/market universe/);
  await fits(page, 'market universe');
  await button('Continue').click();

  const search = page.getByPlaceholder(/Search or type a ticker/).first();
  await heading(/Add your watchlist/);
  await search.fill('AMD');
  await button('Add').click();
  await fits(page, 'watchlist');
  await button('Continue').click();

  await heading(/Add your holdings/);
  await search.fill('NVDA');
  await button('Add').click();
  await page.getByPlaceholder('Qty').fill('10');
  await page.getByPlaceholder('Avg buy price').fill('100');
  await fits(page, 'holdings');
  await button('Continue').click();

  for (const [name, title] of [
    ['strategy', /Choose your trading strategy/],
    ['context', /Your money \(optional\)/],
  ] as const) {
    await heading(title);
    await fits(page, name);
    await button('Continue').click();
  }
  // Capital is Solo's last question. The flow saves and goes home without Alerts.
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(page.getByRole('heading', { name: /Review your notification options/ })).toHaveCount(0);
  await fits(page, 'home after setup');
});
