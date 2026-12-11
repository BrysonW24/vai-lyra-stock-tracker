import { asReturningVisitor, expect, test } from './support';

/**
 * Row 497 (V5B-066): the IPO table needed 1040px, so at 768 its box (721px) scrolled sideways and Return and the
 * columns after it were off screen. Measured in a real browser: the box the table sits in does not scroll
 * sideways at 768 or 1280.
 */
for (const width of [768, 1280]) {
  test(`the IPO table fits its box at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await asReturningVisitor(page);
    await page.goto('/ipos');
    const table = page.locator('[data-ipo-table]');
    await expect(table).toBeVisible();
    const fit = await table.evaluate((node) => {
      const box = node.parentElement as HTMLElement;
      return { scroll: box.scrollWidth, client: box.clientWidth, columns: node.querySelectorAll('thead th').length };
    });
    expect(fit.scroll, `table in a ${fit.client}px box`).toBeLessThanOrEqual(fit.client);
  });
}
