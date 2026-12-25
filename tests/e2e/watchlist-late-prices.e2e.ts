import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, started, test } from './support';

/**
 * Edit on the Watchlist while its prices are still on their way. Each row above the form gains its price, bar and
 * level line when they land, which pushes the form down, so here they always land after the page has gone to it:
 * every price is held back until this long after Edit is pressed. The form is held in view for three seconds.
 */
const HELD_BACK_MS = 1_000;
const NAMES = ['UBER', 'SHOP', 'SNOW', 'DDOG', 'PANW', 'CRWD', 'ORCL', 'ABNB', 'DASH', 'SPOT'];

/** The Watchlist with no price yet, the first name's Edit pressed, and the way to let the prices land. */
async function editBeforePrices(page: Page, width: number) {
  await page.setViewportSize({ width, height: 800 });
  await asReturningVisitor(page);
  await page.addInitScript((names) => {
    localStorage.setItem('lyra.watchlist.items', JSON.stringify(names.map((symbol, place) => ({ symbol, targetBuyPrice: 100 + place, targetSignalScore: 70 }))));
  }, NAMES);
  let land = () => {};
  const landed = new Promise<void>((resolve) => { land = resolve; });
  await page.route('**/api/holdings/actions', (route) => {
    const { symbols } = route.request().postDataJSON() as { symbols: string[] };
    return route.fulfill({ json: { actions: Object.fromEntries(symbols.map((symbol) => [symbol, { currency: 'USD', splits: [], dividends: [], closes: {} }])) } });
  });
  await page.route('**/api/ticker-lookup*', async (route) => {
    const { symbol } = route.request().postDataJSON() as { symbol: string };
    await landed;
    await route.fulfill({ json: { valid: true, symbol, name: symbol, price: 150, currency: 'USD', exchange: 'TEST', changePercent: 1, asOf: new Date(Date.now() - 86_400_000).toISOString() } });
  });

  await page.goto('/watchlist');
  const row = page.locator('[data-watch-list] > li').first();
  const details = row.getByRole('button', { name: `${NAMES[0]} details`, exact: true });
  await started(details);
  await details.click();
  // Edit level sits one tap down, in the opened name's More row. The list is measured below, with it already open.
  await row.locator('[data-row-more] summary').click();
  await row.getByRole('button', { name: `Edit watch rule for ${NAMES[0]}` }).click();
  const pressed = Date.now();
  const level = page.locator('#watch-rule input[name="targetPrice"]');
  await expect(level).toBeFocused();

  const list = page.locator('[data-watch-list]');
  const height = async () => (await list.boundingBox())!.height;
  const before = await height();
  return {
    level,
    /** Lets the prices land, waits until the rows have grown, and says how long after Edit they landed. */
    async pricesLand() {
      await page.waitForTimeout(Math.max(0, HELD_BACK_MS - (Date.now() - pressed)));
      const after = Date.now() - pressed;
      land();
      await expect.poll(async () => (await height()) - before, { message: 'the rows above the form grow as the prices land' }).toBeGreaterThan(150);
      return after;
    },
  };
}

for (const width of [320, 375, 430]) {
  test(`the form stays clear of the bottom bar when prices land after Edit at ${width}`, async ({ page }) => {
    const { level, pricesLand } = await editBeforePrices(page, width);
    const bar = page.locator('nav[aria-label="Primary"]').filter({ visible: true }).last();
    const more = page.locator('#watch-rule [aria-controls="watch-rule-more"]');
    const clear = async (when: string) => {
      const top = (await bar.boundingBox())!.y;
      const box = (await level.boundingBox())!;
      const moreBox = (await more.boundingBox())!;
      expect(box.y, `the price box is on the screen ${when}`).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, `the price box ends above the bottom bar ${when}`).toBeLessThanOrEqual(top);
      expect(moreBox.y + moreBox.height, `More ends above the bottom bar ${when}`).toBeLessThanOrEqual(top);
    };
    await expect(() => clear('before any price')).toPass({ timeout: 4_000 });
    const after = await pricesLand();
    await expect(() => clear(`with prices landing ${after}ms after Edit`)).toPass({ timeout: 4_000 });
  });
}

test('a reader who has gone back up is left there when the prices land', async ({ page }) => {
  const { pricesLand } = await editBeforePrices(page, 375);
  // A phone engine has no wheel to turn, so the page is told of one, then goes up as it would have.
  await page.evaluate(() => {
    window.dispatchEvent(new WheelEvent('wheel', { deltaY: -400 }));
    document.documentElement.scrollTo({ top: 0, behavior: 'instant' });
  });
  const after = await pricesLand();
  // Two frames, for a correction that would come after the rows are drawn.
  await page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); }));
  expect(await page.evaluate(() => scrollY), `prices landing ${after}ms after Edit`).toBe(0);
});
