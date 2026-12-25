import { asReturningVisitor, expect, test } from './support';

/** The kit's `LineDays` in the visual library's holding tiles: a long span, a week, and the widest short pair, on one line at each width. */
for (const width of [320, 375, 430]) {
  test(`a small chart's two days sit on one line inside its tile at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');
    const tiles = page.getByRole('list', { name: 'Example holdings' }).filter({ has: page.locator('[data-line-days]') });
    await expect(tiles.locator('[data-line-days]')).toHaveCount(3);
    await expect(tiles.getByText(width < 360 ? 'Aug 2025' : '14 Aug 2025', { exact: true })).toBeVisible();
    await expect(tiles.getByText(width < 360 ? '16 Dec' : 'Wed 16 Dec', { exact: true })).toBeVisible();
    await expect(tiles.getByText(width < 360 ? 'Nov 2025' : '10 Nov 2025', { exact: true })).toBeVisible();
    const found = await tiles.locator('[data-line-days]').evaluateAll((rows) =>
      rows.map((row) => {
        const [first, last] = [row.firstElementChild!, row.lastElementChild!].map((end) => end.getBoundingClientRect()) as [DOMRect, DOMRect];
        return { sameLine: Math.abs(first.top - last.top) < 2, gap: last.left - first.right, inside: row.scrollWidth <= row.clientWidth };
      }),
    );
    for (const row of found) {
      expect(row.sameLine).toBe(true);
      expect(row.gap).toBeGreaterThanOrEqual(5.5);
      expect(row.inside).toBe(true);
    }
  });
}
