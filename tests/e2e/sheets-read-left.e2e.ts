import type { Locator } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/** Where the words start and end, which is not where their box does. */
const words = (at: Locator) => at.evaluate((el) => {
  const range = document.createRange();
  range.selectNodeContents(el);
  const { left, right } = range.getBoundingClientRect();
  return { left, right };
});

/** A sheet is drawn where it is opened from, and this one opens from a centred empty state. */
for (const width of [375, 1280]) {
  test(`the feedback sheet reads from the left when a centred page opens it, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await asReturningVisitor(page);
    await page.route('**/api/feedback', (route) => route.fulfill({ json: { publicRepo: 'example/repo', privateContact: false } }));
    await page.route('**/api/feedback/mine*', (route) => route.fulfill({ json: { ok: true, raised: [], states: {}, readAt: null } }));
    await page.goto('/feedback');

    const line = page.getByText('What should Lyra do next?', { exact: true });
    await expect(line).toHaveCSS('text-align', 'center');
    await page.locator('section').filter({ has: line }).getByRole('button', { name: 'Send feedback' }).click();
    const sheet = page.getByRole('dialog', { name: 'Send feedback' });

    const box = (await sheet.getByRole('textbox', { name: 'What should change?' }).boundingBox())!;
    const label = await words(sheet.getByText('What should change?', { exact: true }));
    expect(Math.abs(label.left - box.x)).toBeLessThanOrEqual(2);
    await expect(sheet.getByText('What goes on GitHub', { exact: true })).toHaveCSS('text-align', 'left');

    // A line that asks to be centred still is.
    const waiting = sheet.getByText('Write something to post it.', { exact: true });
    await expect(waiting).toHaveCSS('text-align', 'center');
  });
}
