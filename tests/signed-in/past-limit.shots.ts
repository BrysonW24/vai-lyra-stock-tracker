import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, expectNoCrash, test } from '../e2e/support';

/**
 * "Past your limit" on Home (goal-limit-home-card-v3.html), for a visitor's own holdings kept on the device: their prices
 * and splits are answered here with made-up figures, so the shares are the drawing's. One holding past the limit, what it
 * means, put away, two past it, and none. A visitor's Ask does not know their holdings, so "Ask about it" is not in these.
 * Pictures land in signed-in-pictures/past-limit.
 */
const LIMIT = 20;
/** A$40,000 in all at A$100 a share, so the shares held are the figures: CBA.AX is A$15,200 of it. */
const ONE = { 'CBA.AX': 152, 'BHP.AX': 64, 'WES.AX': 64, 'TLS.AX': 60, 'CSL.AX': 60 };
const TWO = { 'CBA.AX': 152, 'BHP.AX': 96, 'WES.AX': 52, 'TLS.AX': 50, 'CSL.AX': 50 };
const NONE = { 'CBA.AX': 72, 'BHP.AX': 72, 'WES.AX': 72, 'TLS.AX': 64, 'CSL.AX': 60, 'NAB.AX': 60 };

async function home(page: Page, held: Record<string, number>, theme: string) {
  const now = new Date().toISOString();
  await page.route('**/api/ticker-lookup*', (route) => route.fulfill({ json: { valid: true, price: 100, currency: 'AUD', changePercent: 0, asOf: now } }));
  await page.route('**/api/holdings/actions', (route) =>
    route.fulfill({ json: { actions: Object.fromEntries(Object.keys(held).map((symbol) => [symbol, { currency: 'AUD', splits: [], dividends: [], readAt: now }])) } }));
  await asReturningVisitor(page);
  await page.context().addCookies([{ name: 'lyra_demo', value: '1', domain: 'localhost', path: '/' }]);
  await page.addInitScript(([chosen, holdings, summary]) => {
    window.localStorage.setItem('lyra-theme', chosen!);
    window.localStorage.setItem('lyra.tourSeen', 'true');
    window.localStorage.setItem('lyra.tour.book', 'mine');
    window.localStorage.setItem('lyra.portfolio.holdings', holdings!);
    window.localStorage.setItem('lyra.onboarding.summary', summary!);
  }, [
    theme,
    JSON.stringify(Object.entries(held).map(([symbol, quantity]) => ({ symbol, quantity, averageBuyPrice: 95, purchaseDate: '2026-02-03' }))),
    JSON.stringify({ onboarded: true, tradedBefore: 'yes', portfolioCount: 5, watchlistCount: 0, capital: { baseCurrency: 'AUD', maxPositionSizePct: LIMIT } }),
  ]);
  await page.goto('/');
}

for (const width of [320, 375, 430, 1280]) {
  for (const theme of ['light', 'dark']) {
    test(`past your limit at ${width} in ${theme}`, async ({ page }, { project }) => {
      await page.setViewportSize({ width, height: width < 700 ? 812 : 900 });
      const card = page.getByRole('region', { name: 'Past your limit' });
      const shot = async (name: string, what = page.locator('[data-past-limit]')) => {
        await expectNoCrash(page);
        await what.scrollIntoViewIfNeeded();
        await page.screenshot({ path: join('signed-in-pictures/past-limit', `${name}-${project.name}-${width}-${theme}.png`) });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${name} scrolls sideways`).toBeLessThanOrEqual(0);
      };

      await home(page, ONE, theme);
      await expect(card.getByText('CBA.AX is 38% of your portfolio')).toBeVisible({ timeout: 30_000 });
      await expect(card.getByRole('listitem')).toHaveCount(1);
      await shot('1-one-holding');

      await card.getByRole('button', { name: 'What it means' }).click();
      const sheet = page.getByRole('dialog', { name: 'CBA.AX and your limit' });
      await expect(sheet.getByText('A$7,200')).toBeVisible();
      await expect(sheet.getByText('18 points over 20%')).toBeVisible();
      // It slides in, so it is pictured once it has stopped.
      await expect.poll(async () => Math.round((await sheet.boundingBox())!.x + (await sheet.boundingBox())!.width)).toBeLessThanOrEqual(width);
      await shot('2-what-it-means', sheet);
      await sheet.getByRole('button', { name: 'Back' }).click();
      await expect(sheet).toHaveCount(0);

      await card.getByRole('button', { name: 'Not now' }).click();
      await expect(card).toHaveCount(0);
      const back = page.getByRole('button', { name: /^1 flag put away/ });
      await expect(back).toBeVisible();
      await shot('3-put-away');
      await back.click();
      await expect(card).toBeVisible();
    });

    test(`past your limit, two holdings and none, at ${width} in ${theme}`, async ({ page, context }, { project }) => {
      await page.setViewportSize({ width, height: width < 700 ? 812 : 900 });
      await home(page, TWO, theme);
      const card = page.getByRole('region', { name: 'Past your limit' });
      await expect(card.getByText('2 holdings')).toBeVisible({ timeout: 30_000 });
      await expect(card.getByText('BHP.AX is 24% of your portfolio')).toBeVisible();
      await page.locator('[data-past-limit]').scrollIntoViewIfNeeded();
      await page.screenshot({ path: join('signed-in-pictures/past-limit', `4-two-holdings-${project.name}-${width}-${theme}.png`) });

      const calm = await context.newPage();
      await calm.setViewportSize({ width, height: width < 700 ? 812 : 900 });
      await home(calm, NONE, theme);
      // The total is drawn, so the holdings were read, and there is no card.
      await expect(calm.locator('main').getByText('A$40,000').filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
      await expect(calm.locator('[data-past-limit]')).toHaveCount(0);
      await calm.screenshot({ path: join('signed-in-pictures/past-limit', `5-nothing-past-${project.name}-${width}-${theme}.png`) });
    });
  }
}
