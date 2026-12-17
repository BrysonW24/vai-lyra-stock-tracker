import { asReturningVisitor, expect, test } from './support';

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

test('Quick tour controls are at least 44 by 44 pixels on touch screens', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/');
  await page.evaluate(() => window.dispatchEvent(new Event('lyra:tour-open')));

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);

  const next = dialog.getByRole('button', { name: 'Next' });
  const stepTitles = ['This is Home', 'Each name gets a score', 'Ask anything'];
  for (const [index, title] of stepTitles.entries()) {
    await expect(dialog).toHaveAccessibleName(`Quick tour, ${index + 1} of 3`);
    await expect(dialog.getByRole('heading', { name: title, exact: true })).toBeVisible();
    for (const target of await dialog.locator('button, a[href]').all()) {
      const box = await target.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
    if (index < stepTitles.length - 1) await next.click();
  }

  await dialog.getByRole('button', { name: 'Done' }).click();
  await expect(dialog).toHaveCount(0);
});
