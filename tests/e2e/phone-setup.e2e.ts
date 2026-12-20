import type { Page } from '@playwright/test';
import { CONTROL_FLOOR_PX, measureMobile, TAP_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { measureFit } from './label-fit';
import { expect, stubTickerLookup, test } from './support';

/**
 * Phone guard for setup: a newcomer walks every step at 375px, and no step scrolls sideways, sets
 * text under 11px or draws a control under 28px. The steps mirror journeys.e2e.ts.
 */
test.use({ viewport: { width: 375, height: 812 } });

async function fits(page: Page, step: string) {
  await page.evaluate(async () => { await document.fonts.ready; });
  const found = await page.evaluate(measureMobile, {
    textFloor: 11,
    tapFloor: TAP_FLOOR_PX,
    controlFloor: CONTROL_FLOOR_PX,
    bodyFloor: 14,
  });
  if (new URL(page.url()).pathname === '/onboarding') {
    const heading = page.getByRole('main').getByRole('heading', { level: 1 }).first();
    if (await heading.isVisible()) {
      const lines = await heading.evaluate(h => Math.round(h.getBoundingClientRect().height / parseFloat(getComputedStyle(h).lineHeight)));
      expect.soft(lines, step + ' heading fits on one line').toBe(1);
    }
    const { cut } = await page.evaluate(measureFit, TAP_FLOOR_PX);
    expect.soft(cut, step + ': clipped labels').toEqual([]);
  }
  expect.soft(found.overflow, `${step}: sideways scroll ${found.wide.join(' | ')}`).toBeLessThanOrEqual(0);
  expect.soft(found.small, `${step}: text under 11px`).toEqual([]);
  expect.soft(found.short, `${step}: controls drawn under 28px`).toEqual([]);
}

test('phone fit: every setup step for a newcomer', async ({ page }) => {
  test.setTimeout(180_000);
  await stubTickerLookup(page);

  await page.goto('/');
  await expect(page).toHaveURL(/\/welcome/);
  await page.getByRole('link', { name: 'Set up Lyra' }).first().click();
  await expect(page).toHaveURL(/\/onboarding/);

  const main = page.getByRole('main');
  const button = (name: string) => main.getByRole('button', { name, exact: true });
  const heading = (name: RegExp) => expect(main.getByRole('heading', { level: 1, name })).toBeVisible();

  await heading(/How experienced are you\?/);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 812 });
    await fits(page, 'experience at ' + width + 'px');
  }
  await page.setViewportSize({ width: 375, height: 812 });

  for (const [step, answer] of [
    ['experience', /^Intermediate/], ['style', /^Long-term investor/], ['goal', /^Grow my portfolio/],
    ['timeframe', /^Weekly$/], ['risk', /^Balanced/],
  ] as const) {
    const option = main.getByRole('radio', { name: answer });
    await expect(option).toBeVisible();
    await fits(page, step);
    await option.click();
  }
  await heading(/Which company sizes/);
  await main.getByRole('checkbox', { name: /^Mega/ }).click();
  await fits(page, 'company sizes');
  await button('Continue').click();

  const search = main.getByRole('textbox', { name: 'Ticker or company name' });
  await heading(/What will you watch/);
  await search.fill('AMD');
  await button('Add').click();
  await expect(button('Remove AMD')).toBeVisible();
  await fits(page, 'watchlist');
  await button('Continue').click();

  await heading(/What do you own/);
  await search.fill('NVDA');
  await button('Add').click();
  await main.getByRole('textbox', { name: 'Shares of NVDA' }).fill('10');
  await main.getByRole('textbox', { name: 'Average price paid for NVDA' }).fill('100');
  await fits(page, 'holdings');
  await button('Finish').click();
  await heading(/Solo cannot message you/);
  await fits(page, 'Solo account explanation');
  await button('Finish').click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(page.getByRole('heading', { name: /Review your notification options/ })).toHaveCount(0);
  await fits(page, 'home after setup');

  // These answers now open independently after setup. Keep measuring both at phone width.
  await page.goto('/onboarding?beat=strategy&only=1');
  for (const [title, answer] of [
    [/How often will you trade/, 'Weekly'],
    [/Your risk appetite/, 'Balanced'],
    [/What’s your approach/, 'Ride momentum'],
    [/How much volatility/, 'Some'],
  ] as const) {
    await heading(title);
    await fits(page, `strategy: ${answer}`);
    await button(answer).click();
  }
  await heading(/Oversold Recovery/);
  await fits(page, 'strategy match');
  await button('See all seven').click();
  await heading(/All seven/);
  await fits(page, 'strategy list');
  await main.getByRole('button', { name: /^Oversold Bounce/ }).click();
  await heading(/Oversold Bounce/);
  await button('Use this').click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);

  await page.goto('/onboarding?beat=capital&only=1');
  await heading(/How much to invest/);
  const cash = main.getByRole('textbox', { name: 'Cash available' });
  await cash.fill('-5');
  await expect(button('Continue')).toBeDisabled();
  await fits(page, 'money with inline error');
  await cash.fill('5000');
  await button('Continue').click();
  await heading(/The most in one holding/);
  await button('10%').click();
  await fits(page, 'money limits');
  await button('Done').click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
});
