import { asReturningVisitor, expect, test } from './support';

/** Row 570: the "Price as of" tile wraps instead of being cut at phone widths ("Latest daily clo...", "fetched 3 minute..."). */
for (const width of [320, 375]) {
  test(`price-as-of tile text is whole at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await asReturningVisitor(page);
    await page.goto('/tickers/NVDA');
    await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
    const tile = page.locator('div', { has: page.getByText('Price as of', { exact: true }) }).last();
    await expect(tile).toBeVisible();
    const cut = await tile.locator('p').evaluateAll((nodes) =>
      nodes.filter((n) => n.scrollWidth > n.clientWidth || getComputedStyle(n).textOverflow === 'ellipsis').map((n) => n.textContent),
    );
    expect(cut, `cut text at ${width}px`).toEqual([]);
  });
}
