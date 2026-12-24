import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * Home on a laptop never leaves half a row blank, whichever card is added or taken off in Customise.
 * A reader's own order is drawn two to a row, so a card whose neighbour is wide, or draws nothing for
 * this reader, has no partner: it must take the row. Measured in the browser, since only layout shows it.
 */
test.use({ viewport: { width: 1440, height: 1000 }, isMobile: false, hasTouch: false });

/** Cards alone in a row they do not fill, and how many share one. */
const rows = (page: Page) =>
  page.locator('[data-home-widgets]').evaluate((home) => {
    const width = home.getBoundingClientRect().width;
    const cards = [...home.querySelectorAll('[data-widget]')]
      .map((card) => ({ id: card.getAttribute('data-widget'), box: card.getBoundingClientRect() }))
      .filter(({ box }) => box.height > 0);
    const beside = (a: DOMRect, b: DOMRect) => a !== b && a.top < b.bottom && a.bottom > b.top;
    const half = cards.filter(({ box }) => box.width < width * 0.7);
    return {
      halfBlank: half.filter(({ box }) => !cards.some((other) => beside(box, other.box))).map(({ id }) => id),
      sharing: half.length,
    };
  });

test('no card added to or taken off Home leaves half a row blank', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/');
  await expect(page.locator('[data-home-wide]')).toBeVisible();
  await page.getByRole('button', { name: 'Customise', exact: true }).click();
  const sheet = page.getByRole('dialog');
  const changes = await sheet.locator('[data-customise^="add:"], [data-customise^="remove:"]').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-customise')!));
  expect(changes.length).toBeGreaterThan(25);

  for (const change of changes) {
    const [act, id] = change.split(':');
    await sheet.locator(`[data-customise="${change}"]`).click();
    await expect(page.locator(`[data-home-widgets] [data-widget="${id}"]`)).toHaveCount(act === 'add' ? 1 : 0);
    // The Australia tape is the one card Lyra's own two stacks allow for, on or off.
    if (id !== 'au-tape') await expect(page.locator('[data-home-wide]')).toHaveCount(0);
    await expect.poll(async () => (await rows(page)).halfBlank, { message: `${act} ${id}: cards alone in half a row` }).toEqual([]);
    expect((await rows(page)).sharing, `${act} ${id}: cards still sit two to a row`).toBeGreaterThan(1);
    await sheet.getByRole('button', { name: "Reset to Lyra's order" }).click();
    await expect(page.locator('[data-home-wide]')).toBeVisible();
  }
});
