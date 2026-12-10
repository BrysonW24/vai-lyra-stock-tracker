import { asReturningVisitor, expect, test } from './support';

/**
 * The watchlist tiles at phone widths: every tile label must fit inside its tile at 12px (scrollWidth no more than
 * clientWidth). A jsdom class check proves nothing about fit, so this measures in a real browser. Solo (demo) view shows four tiles
 * (row 508); the account view draws the same RuleTile in its own grid.
 */
for (const width of [320, 375, 400, 768]) {
  test(`watchlist tile labels fit at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await asReturningVisitor(page);
    await page.goto('/watchlist');
    await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
    const labels = page.locator('[data-tile-label]');
    expect(await labels.count()).toBeGreaterThanOrEqual(4);
    const widths = await labels.evaluateAll((nodes) =>
      nodes.map((node) => ({ text: node.textContent ?? '', scroll: node.scrollWidth, client: node.clientWidth, size: parseFloat(getComputedStyle(node).fontSize) })),
    );
    for (const label of widths) {
      expect(label.scroll, `${label.text} is cut at ${width}px`).toBeLessThanOrEqual(label.client);
      expect(label.size, `${label.text} is under 12px`).toBeGreaterThanOrEqual(12);
    }
  });
}
