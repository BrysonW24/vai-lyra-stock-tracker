import { asReturningVisitor, expect, test } from './support';

/**
 * The watchlist tiles at phone widths: every tile label must fit inside its tile at 12px (scrollWidth no more than
 * clientWidth). A jsdom class check proves nothing about fit, so this measures in a real browser.
 * Simple has two plain-language tiles; Full keeps the four detailed Solo tiles (row 508).
 */
for (const width of [320, 375, 400, 768]) {
  for (const mode of ['simple', 'full'] as const) {
    test(`${mode} watchlist tile labels fit at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await asReturningVisitor(page);
      await page.context().addCookies([{ name: 'lyra_view', value: mode, domain: 'localhost', path: '/' }]);
      await page.goto('/watchlist');
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
      const labels = page.locator('[data-tile-label]');
      const names = await labels.allTextContents();
      if (mode === 'simple') {
        expect(names).toEqual(['Watching', 'Near your level']);
        const tiles = page.getByRole('region', { name: 'Your watchlist in numbers' }).getByRole('button');
        await expect(tiles).toHaveCount(2);
        for (const tile of await tiles.all()) {
          expect(await tile.evaluate((node) => node.getBoundingClientRect().height)).toBeGreaterThanOrEqual(44);
        }
        await tiles.nth(0).click();
        await expect(tiles.nth(0).locator('..').getByRole('note')).toHaveText('Names saved on this device.');
        await tiles.nth(1).click();
        await expect(tiles.nth(1).locator('..').getByRole('note')).toHaveText('Price above the level you set and within 5% of it.');
      } else {
        expect(names).toEqual(['Watching', 'With targets', 'Approaching', 'Triggered']);
      }
      const widths = await labels.evaluateAll((nodes) =>
        nodes.map((node) => ({ text: node.textContent ?? '', scroll: node.scrollWidth, client: node.clientWidth, size: parseFloat(getComputedStyle(node).fontSize) })),
      );
      for (const label of widths) {
        expect(label.scroll, `${label.text} is cut at ${width}px`).toBeLessThanOrEqual(label.client);
        expect(label.size, `${label.text} is under 12px`).toBeGreaterThanOrEqual(12);
      }
    });
  }
}
