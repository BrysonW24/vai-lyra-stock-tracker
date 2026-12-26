import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/** The kit's `KeptRoom` on its frame in the visual library: reading, read, nothing to say and failed are one height. */
for (const width of [320, 375, 430]) {
  test(`a card that waits on a read is one height in every state at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');
    const card = page.locator('section', { has: page.getByRole('heading', { name: 'A card that waits on a read, at one height' }) });
    await expect(card.locator('[data-kept-room]')).toHaveCount(6);
    await expect(card.getByText('Example: reading the prices')).toBeVisible();
    const found = await card.evaluate((frame) =>
      [...frame.querySelectorAll('[data-kept-room]')].map((room) => ({
        height: Math.round(room.getBoundingClientRect().height * 10) / 10,
        grey: room.querySelector('[data-skeleton]')?.getBoundingClientRect().height ?? null,
        seen: getComputedStyle(room.querySelector('[data-room-shape]')!).visibility,
      })),
    );
    expect(new Set(found.slice(0, 4).map((room) => room.height)).size).toBe(1);
    // An answer that is the shape itself, links and margins and all, takes the shape's own height.
    expect(found[5]!.height).toBe(found[4]!.height);
    expect(found[4]!.height).toBeGreaterThan(found[0]!.height);
    expect(found[0]!.height).toBeGreaterThan(80);
    // The grey block fills what the line of words leaves.
    expect(found[0]!.grey!).toBeGreaterThan(40);
    expect(found.map((room) => room.seen)).toEqual(Array(6).fill('hidden'));
  });
}

/**
 * Portfolio's lines for each holding, on a book kept on this device, with the daily prices held back until the returned
 * function is called. Look around's sample is the same card: tests/signed-in/look-around.shots.ts.
 */
async function portfolioWaiting(page: Page, width: number, indexRead = true) {
  await page.setViewportSize({ width, height: 800 });
  await asReturningVisitor(page);
  const dates = Array.from({ length: 420 }, (_, at) => new Date(Date.now() - (420 - at) * 86_400_000).toISOString().slice(0, 10));
  const lastDay = dates[dates.length - 1]!;
  await page.addInitScript((bought) => {
    localStorage.setItem('lyra.portfolio.holdings', JSON.stringify(['CBA.AX', 'CSL.AX', 'BHP.AX', 'WES.AX'].map((symbol, place) => ({ symbol, quantity: 10 + place, averageBuyPrice: 100, purchaseDate: bought[place] }))));
  }, [40, 120, 200, 300].map((at) => dates[at]!));
  const rising = (from: number, to: number) => ({ dates, closes: dates.map((_, at) => from + ((to - from) * at) / (dates.length - 1)) });
  const asked = (body: string | null) => (JSON.parse(body ?? '{}') as { symbols: string[] }).symbols;
  let land = () => {};
  const landed = new Promise<void>((resolve) => { land = resolve; });
  await page.route('**/api/ticker-lookup*', (route) => {
    const { symbol } = route.request().postDataJSON() as { symbol: string };
    return route.fulfill({ json: { valid: true, symbol, name: symbol, price: 140, currency: 'AUD', exchange: 'ASX', changePercent: 1, asOf: `${lastDay}T03:00:00Z`, sessionDate: lastDay, source: 'Yahoo Finance' } });
  });
  await page.route('**/api/holdings/actions', (route) => route.fulfill({ json: { actions: Object.fromEntries(asked(route.request().postData()).map((symbol) => [symbol, { currency: 'AUD', splits: [], dividends: [], closes: {} }])) } }));
  await page.route('**/api/holdings/closes', async (route) => {
    await landed;
    await route.fulfill({ json: { closes: Object.fromEntries(asked(route.request().postData()).map((symbol) => [symbol, rising(100, 140)])) } });
  });
  await page.route('**/api/portfolio/frame', async (route) => {
    await landed;
    await (indexRead ? route.fulfill({ json: { audPerUsd: 1.5, rateSession: lastDay, indices: { USD: rising(100, 125), AUD: null }, funds: { USD: null, AUD: null } } }) : route.fulfill({ status: 503, json: {} }));
  });
  await page.goto('/portfolio');
  const card = page.locator('[data-against-index]');
  await expect(card.locator('[data-kept-room="reading"]')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const height = async () => Math.round((await card.boundingBox())!.height);
  return { card, height, land };
}

for (const width of [320, 375, 430, 1280]) {
  test(`Portfolio's lines for each holding take the room they will need while they are read at ${width}`, async ({ page }) => {
    const { card, height, land } = await portfolioWaiting(page, width);
    const waiting = await height();
    land();
    await expect(card.getByRole('list', { name: 'Holdings in the chart' }).getByRole('listitem')).toHaveCount(5);
    await expect(card).not.toHaveAttribute('aria-busy', 'true');
    expect(Math.abs((await height()) - waiting), `it was ${waiting} high while it was read`).toBeLessThanOrEqual(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(0);
  });

  test(`Portfolio's first card leaves no gap when there is nothing to draw at ${width}`, async ({ page }) => {
    const { card, height, land } = await portfolioWaiting(page, width, false);
    const waiting = await height();
    land();
    await expect(card.getByText('could not be read just now.')).toBeVisible();
    await expect(card.locator('[data-kept-room]')).toHaveCount(0);
    expect(await height(), 'it is as short as what it says').toBeLessThan(waiting - 150);
    const under = await card.evaluate((node) => node.getBoundingClientRect().bottom - Math.max(...[...node.querySelectorAll('p')].map((words) => words.getBoundingClientRect().bottom)));
    expect(under, "nothing under its last words but the card's own edge").toBeLessThanOrEqual(20);
  });
}
