import { asReturningVisitor, expect, test } from './support';

test.use({ viewport: { width: 320, height: 812 }, hasTouch: true });

test('a long shared stat tile keeps every money digit at 320px', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/visual-library');

  const figure = page.locator('[data-figure="value"]').filter({ hasText: '$1,234,567.89' }).first();
  await expect(figure).toBeVisible();
  expect((await figure.innerText()).replace(/\s/g, '')).toBe('$1,234,567.89');

  const fit = await figure.evaluate((node) => {
    const tile = node.closest('.terminal-panel');
    const figureBox = node.getBoundingClientRect();
    const tileBox = tile!.getBoundingClientRect();
    return {
      clipped: node.scrollWidth > node.clientWidth || tile!.scrollWidth > tile!.clientWidth,
      figureRight: figureBox.right,
      tileRight: tileBox.right,
      pageWidth: document.documentElement.scrollWidth,
      viewportWidth: window.innerWidth,
    };
  });
  expect(fit.clipped).toBe(false);
  expect(fit.figureRight).toBeLessThanOrEqual(fit.tileRight + 1);
  expect(fit.pageWidth).toBeLessThanOrEqual(fit.viewportWidth);
});
