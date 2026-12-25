import { asReturningVisitor, expect, test } from './support';

/**
 * Row 615 (walk V9-019): the watchlist triggers table sat in a 797px box at 1280 and a 721px box at 768 but
 * needed 1120px, so its last columns were behind a sideways scroll. Measured in a real browser: the box the
 * table sits in does not scroll sideways, closed or with every name's detail row open. Solo (demo) shows the
 * rules saved on the device, so four are saved first, one with a long note.
 */
const RULES = [
  { symbol: 'NVDA', targetBuyPrice: 120, notes: 'Waiting for the reset after earnings; size small and add on a higher low if the histogram keeps turning up.' },
  { symbol: 'AAPL', targetBuyPrice: 180 },
  { symbol: 'MSFT', targetBuyPrice: 400, targetSignalScore: 60 },
  { symbol: 'AVGO', targetBuyPrice: 150 },
];

for (const width of [1280, 768]) {
  test(`the watchlist triggers table fits its box at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await asReturningVisitor(page);
    await page.context().addCookies([{ name: 'lyra_view', value: 'full', domain: 'localhost', path: '/' }]);
    await page.addInitScript((rules) => window.localStorage.setItem('lyra.watchlist.items', JSON.stringify(rules)), RULES);
    await page.goto('/watchlist');
    await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
    const table = page.locator('[data-watch-table]');
    await expect(table).toBeVisible();
    await expect(table.locator('tbody > tr:not([data-watch-detail])')).toHaveCount(RULES.length);

    const fit = () =>
      table.evaluate((node) => {
        const box = node.parentElement as HTMLElement;
        return { scroll: box.scrollWidth, client: box.clientWidth, table: node.getBoundingClientRect().width };
      });
    const closed = await fit();
    expect(closed.scroll, `table ${closed.table}px in a ${closed.client}px box`).toBeLessThanOrEqual(closed.client);

    for (const { symbol } of RULES) {
      await table.getByRole('button', { name: `Show RSI, MACD, volume, notes, Edit level and Remove for ${symbol}`, exact: true }).click();
    }
    await expect(table.locator('[data-watch-detail]:not([hidden])')).toHaveCount(RULES.length);
    const opened = await fit();
    expect(opened.scroll, `open: table ${opened.table}px in a ${opened.client}px box`).toBeLessThanOrEqual(opened.client);
  });

  test(`the Simple watchlist keeps its rows usable at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await asReturningVisitor(page);
    await page.context().addCookies([{ name: 'lyra_view', value: 'simple', domain: 'localhost', path: '/' }]);
    await page.addInitScript((rules) => window.localStorage.setItem('lyra.watchlist.items', JSON.stringify(rules)), RULES);
    await page.goto('/watchlist');
    const table = page.locator('[data-watch-table]');
    await expect(table).toBeHidden();
    const list = page.locator('[data-watch-list]');
    await expect(list).toBeVisible();
    // The row's own link. A closed row keeps its opened part in the page, hidden, and that part has an Open link too.
    const rows = list.locator('a[href^="/tickers/"]:visible');
    await expect(rows).toHaveCount(RULES.length);
    const fit = await list.evaluate((node) => ({ scroll: node.scrollWidth, client: node.clientWidth }));
    expect(fit.scroll, `Simple rows in a ${fit.client}px box`).toBeLessThanOrEqual(fit.client);
    for (const row of await rows.all()) {
      expect(await row.evaluate((node) => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
    }
  });
}
