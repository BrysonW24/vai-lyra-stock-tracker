import type { Page } from '@playwright/test';
import { CONTROL_FLOOR_PX, measureMobile, TAP_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { measureFit } from './label-fit';
import { expect, readLocal, started, stubTickerLookup, test } from './support';

/**
 * Phone guard for setup: a newcomer walks every step at 375px, and no step scrolls sideways, sets
 * text under 11px or draws a control under 28px. The steps mirror journeys.e2e.ts.
 */
test.use({ viewport: { width: 375, height: 812 } });

const TRADES = [
  'Date,Reference,Type,Code,Quantity,Unit Price,Brokerage',
  '03/02/2026,N1,B,CBA,10,100,10',
  '04/02/2026,N2,B,BHP,20,40,10',
].join('\n');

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

  await heading(/What do you own\?/);
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 812 });
    await fits(page, 'what you own at ' + width + 'px');
  }
  await page.setViewportSize({ width: 375, height: 812 });
  await fits(page, 'what you own');

  // A broker file is only read until the reader says it is theirs. The trades are made up.
  await started(button('Load your CommSec file'));
  const file = (text: string) => main.locator('input[type="file"]').setInputFiles({ name: 'trades.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
  await file('this is not a broker file');
  await expect(main.getByText('That file could not be read')).toBeVisible();
  await fits(page, 'a file that could not be read');
  await file(TRADES);
  await heading(/2 holdings found/);
  await expect(main.getByRole('region', { name: 'Are these right?' })).toBeVisible();
  await fits(page, 'check them');
  expect(await readLocal(page, 'lyra.portfolio.holdings') ?? []).toEqual([]);
  await button('Fix one').click();
  await fits(page, 'fix one');
  await button('Done').click();
  await button('Back').click();

  await heading(/What do you own\?/);
  await button('Type a holding').click();
  await heading(/Type a holding/);
  await fits(page, 'type a holding');
  await main.getByRole('textbox', { name: 'Ticker or company name' }).fill('NVDA');
  await button('Add').click();
  await main.getByRole('textbox', { name: 'Average price paid for NVDA' }).fill('100');
  await button('This is mine').click();
  await expect(main.getByRole('alert')).toContainText('Enter how many shares you hold');
  await fits(page, 'a typed holding with its error');
  await main.getByRole('textbox', { name: 'Shares of NVDA' }).fill('10');
  await button('This is mine').click();
  await heading(/Your first holding is in/);
  await fits(page, 'the last screen');
  await button('Open Home').click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(page.getByRole('heading', { name: /Review your notification options/ })).toHaveCount(0);
  await fits(page, 'home after setup');

  // These answers now open independently after setup. Keep measuring both at phone width.
  await page.goto('/onboarding?beat=strategy&only=1');
  // Setup no longer asks how long they hold, so it is asked here first, and it leads the match.
  await heading(/How long do you hold/);
  await fits(page, 'strategy: how long');
  await main.getByRole('button', { name: /^Years/ }).click();
  await heading(/How much volatility/);
  await fits(page, 'strategy: volatility');
  await button('Some').click();
  await heading(/Trend Continuation/);
  await fits(page, 'strategy match');
  await button('See all seven').click();
  await heading(/All seven/);
  await fits(page, 'strategy list');
  // A tap in All seven uses that set and goes home.
  await main.getByRole('button', { name: /^Oversold Bounce/ }).click();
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
