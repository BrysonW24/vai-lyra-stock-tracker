import { measureFit } from './label-fit';
import { asReturningVisitor, expect, test } from './support';

/**
 * Row 626 (walk V9-E057): on /models at 1280px, source labels like "Price, volume and indicator
 * history" (182px in 116px) and the run stats ("Companies considered" in 64px) were cut. They now
 * wrap or have room at every width. The question's rows are measured too, once opened. Measured in the page, not read from class names.
 */
for (const width of [375, 768, 1024, 1280]) {
  test(`labels fit at ${width}px: /models`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await asReturningVisitor(page);
    await page.goto('/models');
    await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
    await expect(page.locator('main')).toBeVisible();
    const found = await page.evaluate(measureFit, 0);
    expect(found.cut, `labels wider than their box at ${width}px on /models`).toEqual([]);
    await page.getByRole('button', { name: /^Change the question/ }).click();
    await expect(page.getByRole('button', { name: /^Data sources,/ })).toBeVisible();
    const opened = await page.evaluate(measureFit, 0);
    expect(opened.cut, `labels wider than their box at ${width}px on /models, the question open`).toEqual([]);
  });
}
