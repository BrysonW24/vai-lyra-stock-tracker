import { asReturningVisitor, expect, test } from './support';

/**
 * The watchlist counts at phone widths: every count label must fit its box at 12px or more (scrollWidth no more than
 * clientWidth). A jsdom class check proves nothing about fit, so this measures in a real browser.
 * The counts are one line that opens: Simple names three counts, Full keeps the detailed Solo ones (row 508).
 */
for (const width of [320, 375, 400, 768]) {
  for (const mode of ['simple', 'full'] as const) {
    test(`${mode} watchlist count labels fit at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await asReturningVisitor(page);
      await page.context().addCookies([{ name: 'lyra_view', value: mode, domain: 'localhost', path: '/' }]);
      await page.addInitScript(() => {
        localStorage.setItem('lyra.watchlist.items', JSON.stringify([{ symbol: 'AMD', targetBuyPrice: 460 }]));
      });
      await page.goto('/watchlist');
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
      const counts = page.locator('[data-watch-counts]');
      const summary = counts.locator('summary');
      expect((await summary.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await expect(summary).toHaveText(/1\s*watching/);
      const unit = summary.getByText('watching', { exact: true });
      expect(await unit.evaluate((node) => parseFloat(getComputedStyle(node).fontSize))).toBeGreaterThanOrEqual(12);
      expect(await unit.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
      await summary.click();
      await expect(counts.getByText('Names saved on this device.')).toBeVisible();

      const labels = counts.locator('[data-count-label]');
      expect(await labels.allTextContents()).toEqual(
        mode === 'simple'
          ? ['Watching', 'Near your level', 'Strong']
          : ['Watching', 'Near your level', 'Strong', 'With targets', 'Approaching', 'Triggered'],
      );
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
