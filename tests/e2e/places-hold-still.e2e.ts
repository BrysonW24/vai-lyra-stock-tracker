import type { Locator, Page } from '@playwright/test';
import { asReturningVisitor, expect, started, test } from './support';

/**
 * Three ways to a place far down a page whose prices are still on their way: pressed on the page, Back to a row, and
 * an address with a # that names a section marked to be held (the Watchlist's form; the goal on Home is the other).
 * Every other # address is scrolled to once and not held: components/__tests__/hash-link-history.test.tsx. The prices always land after the page has gone there, which draws cards and lines above it, and
 * the place must still be where the reader was taken. Edit on the Watchlist, and a reader who has moved since, are in
 * watchlist-late-prices.e2e.ts.
 */
const NAMES = ['UBER', 'SHOP', 'SNOW', 'DDOG', 'PANW', 'CRWD', 'ORCL', 'ABNB', 'DASH', 'SPOT'];

/** Ten names held and watched on this device, with no price until the returned function is called. */
async function pricesHeldBack(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 });
  await asReturningVisitor(page);
  await page.addInitScript((names) => {
    localStorage.setItem('lyra.portfolio.holdings', JSON.stringify(names.map((symbol) => ({ symbol, quantity: 10, averageBuyPrice: 100, purchaseDate: '2026-01-05' }))));
    localStorage.setItem('lyra.watchlist.items', JSON.stringify(names.map((symbol, place) => ({ symbol, targetBuyPrice: 100 + place, targetSignalScore: 70 }))));
  }, NAMES);
  let land = () => {};
  const landed = new Promise<void>((resolve) => { land = resolve; });
  // These cards stay as their outlines: the prices alone are what lands.
  for (const never of ['holdings/closes', 'holdings/health', 'portfolio/frame']) await page.route(`**/api/${never}`, () => new Promise<void>(() => {}));
  await page.route('**/api/holdings/actions', (route) => {
    const { symbols } = route.request().postDataJSON() as { symbols: string[] };
    return route.fulfill({ json: { actions: Object.fromEntries(symbols.map((symbol) => [symbol, { currency: 'USD', splits: [], dividends: [], closes: {} }])) } });
  });
  await page.route('**/api/ticker-lookup*', async (route) => {
    const { symbol } = route.request().postDataJSON() as { symbol: string };
    await landed;
    await route.fulfill({ json: { valid: true, symbol, name: symbol, price: 150, currency: 'USD', exchange: 'TEST', changePercent: 1, asOf: new Date(Date.now() - 86_400_000).toISOString() } });
  });
  return land;
}

/** How far down the page it is, wherever the page is scrolled to. */
const downThePage = (place: Locator) => place.evaluate((element) => element.getBoundingClientRect().top + scrollY);
/** How far the page is from having it at the top, under the room it asks for, or as near as the page's end allows. Moves nothing. */
const offTheTop = (place: Locator) => place.evaluate((element) => {
  const wanted = element.getBoundingClientRect().top + scrollY - parseFloat(getComputedStyle(element).scrollMarginTop);
  return Math.abs(scrollY - Math.min(wanted, document.documentElement.scrollHeight - document.documentElement.clientHeight));
});
const grows = async (place: Locator, from: number, by = 150) =>
  expect.poll(async () => (await downThePage(place)) - from, { message: 'the page above it grows as the prices land' }).toBeGreaterThan(by);

/**
 * Draws the form half a second after the page has loaded, as when it waits behind the loading screen. By then the
 * browser has stopped looking for it, so Lyra brings the reader there and holds it. When the browser gets there first
 * nothing is held: that is a known gap, and this keeps it from deciding the test.
 *
 * The page also gets a screen of room under the form, so the form itself must reach the top. Without it the page ends
 * first, and Safari's test browser works out that end 8px off, the width of the scroll bars it draws.
 */
const formDrawnLate = (page: Page) => page.addInitScript(() => {
  const hidden = new CSSStyleSheet();
  hidden.replaceSync('#watch-rule { display: none }');
  const room = new CSSStyleSheet();
  room.replaceSync('body { padding-bottom: 100vh }');
  document.adoptedStyleSheets = [room, hidden];
  window.addEventListener('load', () => setTimeout(() => {
    document.adoptedStyleSheets = [room];
    // Lyra looks again when something joins the page, as the form itself does when React shows it.
    document.body.append(document.createComment(''));
  }, 500));
});

for (const width of [320, 1280]) {
  test(`pressed on the page: the holdings list stays at the top when prices land at ${width}`, async ({ page }) => {
    const land = await pricesHeldBack(page, width);
    await page.goto('/portfolio');
    const ask = page.getByRole('button', { name: /Every holding as a list/ });
    await started(ask);
    await ask.click();
    const list = page.locator('[data-holdings-list]');
    await expect(list).toBeFocused();
    await expect.poll(() => offTheTop(list)).toBeLessThanOrEqual(2);
    const before = await downThePage(list);
    land();
    await grows(list, before);
    await expect.poll(() => offTheTop(list), { message: 'the list is still at the top' }).toBeLessThanOrEqual(2);
  });

  test(`from a link: the Watchlist's form is where the address said when prices land at ${width}`, async ({ page }) => {
    const land = await pricesHeldBack(page, width);
    await formDrawnLate(page);
    await page.goto('/watchlist#watch-rule');
    const form = page.locator('#watch-rule');
    await expect(page.locator('[data-watch-list] > li')).toHaveCount(NAMES.length);
    await expect.poll(() => offTheTop(form)).toBeLessThanOrEqual(2);
    expect(await page.evaluate(() => scrollY), 'the page went down to the form').toBeGreaterThan(0);
    const before = await downThePage(form);
    land();
    // Each of the ten rows gains its price, bar and level line. On a laptop they wrap less, so the page grows less.
    await grows(form, before, width === 320 ? 150 : 50);
    await expect.poll(() => offTheTop(form), { message: 'the form is still where the address said' }).toBeLessThanOrEqual(2);
  });
}

// The tap gives the row no focus in Safari's engine, so there Back has only the press to go by.
// On a phone alone: on a laptop a holding opens in place, under its row, and there is no Back.
test('Back to a row: it is at the height it was opened from, and stays there when prices land at 320', async ({ page }) => {
  const land = await pricesHeldBack(page, 320);
  await page.goto('/portfolio');
  const row = page.locator('[data-view="list"]').getByRole('button', { name: `${NAMES[4]} details`, exact: true });
  await started(row);
  const top = () => row.evaluate((element) => Math.round(element.getBoundingClientRect().top));
  await row.evaluate((element) => document.documentElement.scrollBy({ top: element.getBoundingClientRect().top - 300, behavior: 'instant' }));
  // Safari scrolls by whole pixels, so the row can start a pixel from 300: Back is held to where it really was.
  const opened = await top();
  expect(Math.abs(opened - 300), 'the row starts well down the screen').toBeLessThanOrEqual(1);
  await row.click();
  await expect(page.locator(`[data-holding-page="${NAMES[4]}"]`)).toBeVisible();
  await page.getByRole('button', { name: 'Back to Portfolio' }).click();
  await expect(row).toBeFocused();
  const offItsHeight = async () => Math.abs((await top()) - opened);
  await expect.poll(offItsHeight).toBeLessThanOrEqual(2);
  const before = await downThePage(row);
  land();
  await grows(row, before);
  await expect.poll(offItsHeight, { message: 'the row is still at the height it was opened from' }).toBeLessThanOrEqual(2);
});
