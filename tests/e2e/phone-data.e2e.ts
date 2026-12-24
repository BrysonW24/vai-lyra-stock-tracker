import type { Page } from '@playwright/test';
import { CONTROL_FLOOR_PX, measureMobile, TAP_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { asReturningVisitor, expect, test } from './support';

/**
 * Phone guard for pages that only break once they hold data: the portfolio with two currencies and
 * the track record with measured rows. The page walk in phone.e2e.ts sees them empty.
 */
test.use({ viewport: { width: 375, height: 812 } });

async function fits(page: Page) {
  const found = await page.evaluate(measureMobile, { textFloor: 11, tapFloor: TAP_FLOOR_PX, controlFloor: CONTROL_FLOOR_PX, bodyFloor: 14 });
  expect.soft(found.overflow, `sideways scroll: ${found.wide.join(' | ')}`).toBeLessThanOrEqual(0);
  // Nothing in the page scrolls sideways inside its own box either, and no amount or line of text is cut off.
  const clipped = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('main table, main .numeric, main p')]
      .filter((el) => el.getClientRects().length)
      .filter((el) => (el.tagName === 'TABLE' ? el.parentElement!.scrollWidth > el.parentElement!.clientWidth : el.scrollWidth > el.clientWidth))
      .map((el) => el.textContent?.slice(0, 40)),
  );
  expect.soft(clipped, 'cut off or scrolling sideways').toEqual([]);
}

async function twoCurrencyPortfolio(page: Page) {
  await asReturningVisitor(page);
  await page.addInitScript(() => {
    localStorage.setItem(
      'lyra.portfolio.holdings',
      JSON.stringify([
        { symbol: 'NVDA', quantity: 1250, averageBuyPrice: 124.5 },
        { symbol: 'CBA.AX', quantity: 2400, averageBuyPrice: 101.25 },
      ]),
    );
  });
  await page.route('**/api/ticker-lookup*', (route) => {
    // The app asks with POST, so the ticker is in the body.
    const symbol = ((route.request().postDataJSON() as { symbol?: string } | null)?.symbol ?? '').toUpperCase();
    const currency = symbol.endsWith('.AX') ? 'AUD' : 'USD';
    return route.fulfill({ json: { valid: true, symbol, name: symbol, price: 150, currency, exchange: 'TEST', changePercent: 1 } });
  });
  await page.goto('/portfolio');
  // The priced value (2,400 x 150), in whole dollars as the render draws book money; the desktop table,
  // hidden on a phone, keeps its cents. The cost, A$243,000, is on screen only until the price arrives.
  await expect(page.getByText(/A\$360,000(?!\.\d)/).first()).toBeVisible();
}

test('phone fit: a portfolio in two currencies', async ({ page }) => {
  await twoCurrencyPortfolio(page);
  await fits(page);
});

test('the holdings table scrolls inside its box, never the page', async ({ page }) => {
  await twoCurrencyPortfolio(page);
  for (const width of [768, 1280, 1440]) {
    await page.setViewportSize({ width, height: 812 });
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { message: `at ${width}px` }).toBeLessThanOrEqual(0);
  }
});

test('phone fit: a track record with measured rows', async ({ page }) => {
  await asReturningVisitor(page);
  const horizons = ['1d', '5d', '20d', '60d'].map((horizon) => ({ horizon, n: 120, winRatePct: 54, avgReturnPct: -12.34, medianReturnPct: 10.56 }));
  await page.route('**/api/track-record', (route) =>
    route.fulfill({
      json: {
        ok: true,
        provenance: 'measured',
        totalOutcomes: 240,
        signalTypes: ['oversold_recovery'],
        window: { from: '2026-06-01', to: '2026-12-01' },
        groups: ['strong_setup', 'watchlist_setup'].map((signalStatus) => ({ signalStatus, totalRows: 120, newest: '2026-12-01', horizons })),
      },
    }),
  );
  await page.goto('/track-record');
  // The win rate is one tap down: its closed row says the rate, and the figure opens under it.
  const rose = page.locator('summary').filter({ hasText: 'How often Strong setups rose' });
  await expect(rose).toContainText('54% rose above costs after 20 days');
  await fits(page);
  await rose.click();
  await expect(page.getByRole('list', { name: 'Strong setups by how long you wait', exact: true })).toBeVisible();
  const summary = page.getByRole('group', { name: '20-day performance' });
  await expect(summary.getByText('Strong setups above costs after 20 days', { exact: true })).toBeVisible();
  await expect(summary.getByText('54%', { exact: true })).toBeVisible();
  await expect(summary.getByText('of 120', { exact: true })).toBeVisible();
  await expect(summary.getByText('Measured since 1 Jun 2026.', { exact: true })).toBeVisible();
  await fits(page);
  // The score bands open one tap deeper, and fit too.
  // The row's summary takes the tap (the name inside it reads as covered to Playwright).
  await page.locator('summary').filter({ hasText: 'By score band' }).click();
  // Each band is a section named for it; its heading also carries the count ("Strong setup 120 signals").
  const band = page.getByRole('region', { name: 'Strong setup', exact: true });
  await expect(band).toBeVisible();
  await expect(band.getByRole('heading')).toContainText('120 signals');
  await fits(page);
});
