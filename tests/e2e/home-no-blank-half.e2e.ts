import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * Home on a laptop never leaves half a row blank, as it first opens and whichever card is added or taken off in Customise: a card with
 * nothing beside it takes the row. Measured in the browser, since only layout shows it.
 */
test.use({ viewport: { width: 1440, height: 1000 }, isMobile: false, hasTouch: false });

/**
 * The narrow columns of Home (a stack, or one card in a row) with nothing beside them for some of their height: what
 * they are, and how many px. Lyra's own layout has some, where one stack ends before the other.
 */
const blankBeside = (page: Page) =>
  page.locator('[data-home-widgets]').evaluate((home) => {
    const width = home.getBoundingClientRect().width;
    const columns = [...home.querySelectorAll('[data-home-stack], [data-home-lead] > [data-widget], [data-home-pair] > [data-widget], [data-home-widgets] > [data-widget]')]
      .map((column) => ({ id: column.getAttribute('data-home-stack') ?? column.getAttribute('data-widget'), box: column.getBoundingClientRect() }))
      .filter(({ box }) => box.height > 0);
    return columns
      .filter(({ box }) => box.width < width * 0.7)
      .map(({ id, box }) => {
        const beside = columns.filter((other) => other.box !== box && other.box.top < box.bottom && other.box.bottom > box.top);
        return { id, alone: beside.length === 0, blank: Math.round(box.bottom - Math.max(box.top, ...beside.map((other) => other.box.bottom))) };
      });
  });

/** The cards drawn in half the width with no other card beside them, one inside a stack included. */
const loneCards = (page: Page) =>
  page.locator('[data-home-widgets]').evaluate((home) => {
    const cards = [...home.querySelectorAll('[data-widget]')]
      .map((card) => ({ id: card.getAttribute('data-widget')!, box: card.getBoundingClientRect() }))
      .filter(({ box }) => box.height > 0);
    const half = home.getBoundingClientRect().width * 0.7;
    return cards.filter(({ box }) => box.width < half && !cards.some((other) => other.box !== box && other.box.top < box.bottom && other.box.bottom > box.top)).map(({ id }) => id);
  });

test('Home leaves no half row blank, as it opens or with a card added or taken off', async ({ page }) => {
  await asReturningVisitor(page);
  // A first visit opens the Quick tour over Home, and it catches every click until it is closed.
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
  await page.goto('/');
  await expect(page.locator('[data-home-wide]')).toBeVisible();
  await expect.poll(async () => (await blankBeside(page)).filter(({ alone }) => alone), { message: 'before any change: cards alone in half a row' }).toEqual([]);
  await page.getByRole('button', { name: 'Customise', exact: true }).click();
  const sheet = page.getByRole('dialog');
  const changes = await sheet.locator('[data-customise^="add:"], [data-customise^="remove:"]').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('data-customise')!));
  expect(changes.length).toBeGreaterThan(25);

  // Lyra's own two stacks stand as drawn, so a tape taken off from under them changes no card beside another.
  const alone = await loneCards(page);
  const deepest = async () => Math.max(0, ...(await blankBeside(page)).map(({ blank }) => blank));

  for (const change of changes) {
    const [act, id] = change.split(':');
    const lyras = await deepest();
    await sheet.locator(`[data-customise="${change}"]`).click();
    await expect(page.locator(`[data-home-widgets] [data-widget="${id}"]`)).toHaveCount(act === 'add' ? 1 : 0);
    await expect.poll(async () => (await blankBeside(page)).filter(({ alone }) => alone), { message: `${act} ${id}: cards alone in half a row` }).toEqual([]);
    if (act === 'remove') {
      const stacked = (await page.locator('[data-home-stack]').count()) > 0;
      await expect.poll(() => loneCards(page), { message: `${act} ${id}: cards alone in half a row, inside a stack too` }).toEqual(stacked ? alone : []);
    }
    // An added card goes under Lyra's own layout, so it never makes a gap deeper than hers.
    if (act === 'add') await expect.poll(deepest, { message: `${act} ${id}: px left blank beside a card` }).toBeLessThanOrEqual(lyras + 1);
    await sheet.getByRole('button', { name: "Reset to Lyra's order" }).click();
    await expect(page.locator(`[data-home-widgets] [data-widget="${id}"]`)).toHaveCount(act === 'add' ? 0 : 1);
  }
});
