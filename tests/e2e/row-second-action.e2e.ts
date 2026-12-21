import { asReturningVisitor, expect, test } from './support';

/** What only a browser can say about a headline row's second action: its tap area, and where it sits. */
for (const width of [320, 1280]) {
  test(`a headline row's second action has its own tap area at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');

    const rows = page.getByRole('listitem').filter({ has: page.getByRole('button', { name: /^Remove from this list: / }) });
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) {
      const words = (await row.getByText(/^Example: /).first().boundingBox())!;
      const link = (await row.getByRole('link').boundingBox())!;
      const action = (await row.getByRole('button').boundingBox())!;
      expect(link.height).toBeGreaterThanOrEqual(44);
      expect(action.height).toBeGreaterThanOrEqual(44);
      // Below the link, never over it, and lined up with the row's words.
      expect(action.y).toBeGreaterThanOrEqual(link.y + link.height - 0.5);
      expect(Math.abs(action.x - words.x)).toBeLessThanOrEqual(1);
    }
  });
}
