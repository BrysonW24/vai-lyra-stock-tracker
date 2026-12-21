import { asReturningVisitor, expect, test } from './support';

/**
 * The renders draw these figures side by side at 375 with small amounts (Paper Bot's Cash free, In positions,
 * Open). At 320, or with a longer amount, only a browser can say whether a figure still fits its tile.
 */
for (const width of [320, 375, 1280]) {
  test(`figures side by side stay whole inside their tiles at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');

    const tiles = async (label: string) => {
      const row = page.locator('dl').filter({ has: page.getByText(label, { exact: true }) });
      await expect(row).toHaveCount(1);
      return row.evaluate((list) => {
        const box = list.getBoundingClientRect();
        return [...list.children].map((tile) => {
          const { left, right, top, width: across } = tile.getBoundingClientRect();
          const text = document.createRange();
          text.selectNodeContents(tile.children[1]!);
          const figure = text.getBoundingClientRect();
          return {
            top,
            across,
            lines: text.getClientRects().length,
            insideRow: left >= box.left - 0.5 && right <= box.right + 0.5,
            figureInside: figure.left >= left && figure.right <= right - 11.5,
          };
        });
      });
    };

    const three = await tiles('Example free');
    for (const tile of [...three, ...(await tiles('Example: at the target')), ...(await tiles('Example long free'))]) {
      expect(tile).toMatchObject({ lines: 1, insideRow: true, figureInside: true });
    }
    // Where there is room the three are equal and on one line, as drawn.
    if (width === 1280) {
      const across = three.map((tile) => tile.across);
      expect(new Set(three.map((tile) => tile.top)).size).toBe(1);
      expect(Math.max(...across) - Math.min(...across)).toBeLessThanOrEqual(1);
    }
  });
}
