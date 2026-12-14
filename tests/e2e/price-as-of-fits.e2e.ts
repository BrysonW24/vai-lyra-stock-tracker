import { asReturningVisitor, expect, test } from './support';

/**
 * Row 570: what the price is as of wraps instead of being cut at phone widths ("Latest daily clo...",
 * "fetched 3 minute..."). Since the ticker page was drawn to its render (mockups/ticker.html), the price
 * card carries it: the price, the day's move and "At the close, Fri 11 Dec" under them.
 */
for (const width of [320, 375]) {
  test(`price card text is whole at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await asReturningVisitor(page);
    await page.goto('/tickers/NVDA');
    await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
    const card = page.getByTestId('ticker-price');
    await expect(card).toBeVisible();
    await expect(card).toContainText('Price');
    const cut = await card.locator('p, span').evaluateAll((nodes) =>
      nodes.filter((n) => n.scrollWidth > n.clientWidth || getComputedStyle(n).textOverflow === 'ellipsis').map((n) => n.textContent),
    );
    expect(cut, `cut text at ${width}px`).toEqual([]);
  });
}
