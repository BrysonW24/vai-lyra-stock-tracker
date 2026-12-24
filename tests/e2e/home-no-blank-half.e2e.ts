import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * Home on a laptop never leaves half a row blank, whichever card is added or taken off in Customise. A card with
 * nothing beside it takes the row, and a short one never sits beside a much taller one. Measured in the browser,
 * since only layout shows it.
 */
test.use({ viewport: { width: 1440, height: 1000 }, isMobile: false, hasTouch: false });

/**
 * The narrow columns of Home (a stack, or one card in a row) with nothing beside them for some of their height: what
 * they are, and how many px. Lyra's own layout has some, where one stack ends before the other.
 */
const blankBeside = (page: Page) =>
  page.locator('[data-home-widgets]').evaluate((home) => {
    const width = home.getBoundingClientRect().width;
    const columns = [...home.querySelectorAll('[data-home-stack], [data-home-lead] > [data-widget], [data-home-widgets] > [data-widget]')]
      .map((column) => ({ id: column.getAttribute('data-home-stack') ?? column.getAttribute('data-widget'), box: column.getBoundingClientRect() }))
      .filter(({ box }) => box.height > 0);
    return columns
      .filter(({ box }) => box.width < width * 0.7)
      .map(({ id, box }) => {
        const beside = columns.filter((other) => other.box !== box && other.box.top < box.bottom && other.box.bottom > box.top);
        return { id, alone: beside.length === 0, blank: Math.round(box.bottom - Math.max(box.top, ...beside.map((other) => other.box.bottom))) };
      });
  });

test('no card added to or taken off Home leaves half a row blank', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/');
  await expect(page.locator('[data-home-wide]')).toBeVisible();
  await page.getByRole('button', { name: 'Customise', exact: true }).click();
  const sheet = page.getByRole('dialog');
  const changes = await sheet.locator('[data-customise^="add:"], [data-customise^="remove:"]').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-customise')!));
  expect(changes.length).toBeGreaterThan(25);

  const deepest = async () => Math.max(0, ...(await blankBeside(page)).map(({ blank }) => blank));
  const lyras = await deepest();

  for (const change of changes) {
    const [act, id] = change.split(':');
    await sheet.locator(`[data-customise="${change}"]`).click();
    await expect(page.locator(`[data-home-widgets] [data-widget="${id}"]`)).toHaveCount(act === 'add' ? 1 : 0);
    await expect.poll(async () => (await blankBeside(page)).filter(({ alone }) => alone), { message: `${act} ${id}: cards alone in half a row` }).toEqual([]);
    // An added card goes under Lyra's own layout, so it never makes a gap deeper than hers.
    if (act === 'add') await expect.poll(deepest, { message: `${act} ${id}: px left blank beside a card` }).toBeLessThanOrEqual(lyras + 1);
    await sheet.getByRole('button', { name: "Reset to Lyra's order" }).click();
    await expect(page.locator(`[data-home-widgets] [data-widget="${id}"]`)).toHaveCount(act === 'add' ? 0 : 1);
  }
});
