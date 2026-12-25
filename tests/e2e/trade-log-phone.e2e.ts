import { chromium, webkit, type Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * On a phone the Trade log cut each company to a few letters, and at 320 wide it broke "-$265,437.50" before its last
 * nought, so it read as another amount. Portfolio's chart printed its first two dates over each other there.
 */
const DAY = 86_400_000;
const iso = (back: number) => new Date(Date.now() - back * DAY).toISOString().slice(0, 10);
const trade = (id: number, symbol: string, shares: number, price: number, cash: number) => ({
  id: `local-${id}`, symbol, side: cash < 0 ? 'buy' : 'sell', notional_value: Math.abs(cash), quantity_delta: cash < 0 ? shares : -shares, fill_price: price, cash_delta: cash,
  status: 'applied', source: 'form', created_at: new Date(Date.now() - DAY).toISOString(), undone_at: null, traded_on: iso(1), currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', cash_moved: null, cash_why: 'none is saved in Lyra',
});
const TRADES = [trade(1, 'PLTR', 15, 207.1, -3106.5), trade(2, 'AAPL', 1250, 212.35, -265437.5), trade(3, 'NVDA', 340, 98.4, 33456), trade(4, 'BHP.AX', 1500, 41.27, -61905)];

const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);

for (const engine of [chromium, webkit]) {
  test(`a logged trade reads whole on a phone, in ${engine.name()}`, async ({ baseURL }) => {
    const browser = await engine.launch();
    const page = await browser.newPage({ baseURL, viewport: { width: 320, height: 800 }, hasTouch: true });
    await asReturningVisitor(page);
    await page.addInitScript((rows) => localStorage.setItem('lyra.trades.logs', JSON.stringify(rows)), TRADES);
    await page.goto('/trades');
    const rows = page.locator('tr:has([data-cash])');
    await expect(rows).toHaveCount(TRADES.length);
    for (const width of [320, 375, 430]) {
      await page.setViewportSize({ width, height: 800 });
      const seen = await rows.evaluateAll((found) => found.map((row) => {
        const lines = (box: Element) => {
          const words = document.createRange();
          words.selectNodeContents(box);
          return new Set([...words.getClientRects()].map((line) => Math.round(line.bottom))).size;
        };
        const cash = row.querySelector('[data-cash]')!;
        const company = row.querySelector('[data-company]')!;
        // Clear of the bottom bar, as a reader brings a row before pressing it.
        row.scrollIntoView({ block: 'center', behavior: 'instant' });
        const at = cash.getBoundingClientRect();
        const edge = row.getBoundingClientRect();
        const press = [0.05, 0.5, 0.95].every((across) => document.elementFromPoint(edge.left + edge.width * across, edge.top + 14)?.closest('button')?.hasAttribute('aria-expanded'));
        const undo = [...row.querySelectorAll('button')].find((button) => button.textContent === 'Undo')!.getBoundingClientRect();
        return { cash: cash.textContent, cashLines: lines(cash), inRow: at.right <= edge.right, cut: company.scrollWidth > company.clientWidth, press, undo: Math.round(Math.min(undo.width, undo.height)) };
      }));
      expect(seen.map((row) => row.cash).sort(), `amounts at ${width}`).toEqual(['+US$33,456', '-A$61,905', '-US$265,437.50', '-US$3,106.50']);
      for (const row of seen) expect(row, `${row.cash} at ${width}`).toMatchObject({ cashLines: 1, inRow: true, cut: false, press: true });
      expect(Math.min(...seen.map((row) => row.undo)), `Undo at ${width}`).toBeGreaterThanOrEqual(44);
      expect(await sideways(page), 'the page does not scroll sideways').toBeLessThanOrEqual(0);
      await page.screenshot({ path: `import-shots/trade-log-${engine.name()}-${width}.png`, fullPage: true });
    }
    await browser.close();
  });

  test(`the dates under Portfolio's chart never touch on a phone, in ${engine.name()}`, async ({ baseURL }) => {
    const browser = await engine.launch();
    const page = await browser.newPage({ baseURL, viewport: { width: 320, height: 800 }, hasTouch: true });
    await asReturningVisitor(page);
    // The day is fixed: from late December a year back, the first two dates are "Dec 2025" and "Apr 2026", the widest pair.
    const today = Date.UTC(2026, 11, 23, 22);
    await page.clock.setFixedTime(today);
    const on = (back: number) => new Date(today - back * DAY).toISOString().slice(0, 10);
    await page.addInitScript(() => localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 80, purchaseDate: '2025-06-02' }])));
    const dates = Array.from({ length: 54 }, (_, week) => on(372 - week * 7));
    const series = { dates, closes: dates.map((_, week) => 100 + week), currency: 'USD' };
    await page.route('**/api/portfolio/frame', (route) => route.fulfill({ json: { audPerUsd: 1.5, rateSession: on(1), indices: { USD: series, AUD: series } } }));
    await page.route('**/api/holdings/closes', (route) => route.fulfill({ json: { closes: { NVDA: series } } }));
    await page.goto('/portfolio');
    await page.getByRole('radio', { name: '1Y', exact: true }).first().click();
    // Two charts carry dates here: the main one, and How far down from the top under it. Each is held to its own.
    const main = page.locator('[data-foot-day]:not([data-fall-chart] *)').filter({ visible: true });
    const fall = page.locator('[data-fall-chart] [data-foot-day]').filter({ visible: true });
    await expect(main).toHaveText([/^Dec 2025$/, /^(Apr|May) 2026$/, /^(Aug|Sep)$/, /^Dec$/]);
    await expect(fall).toHaveText([/^Dec 2025$/, /^Jun$/, /^Dec$/]);
    for (const width of [320, 375, 430]) {
      await page.setViewportSize({ width, height: 800 });
      for (const [chart, days] of [['main', main], ['fall', fall]] as const) {
        const places = await days.evaluateAll((found) => found.map((day) => day.getBoundingClientRect()).map(({ left, right }) => ({ left, right })));
        for (const [place, day] of places.slice(1).entries()) expect(day.left - places[place]!.right, `${chart} chart, date ${place + 2} at ${width}`).toBeGreaterThanOrEqual(3);
      }
      await page.screenshot({ path: `import-shots/portfolio-dates-${engine.name()}-${width}.png` });
    }
    await browser.close();
  });
}
