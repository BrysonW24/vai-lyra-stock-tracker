import { openHome, READERS } from './holds-still';
import { expect, test } from './support';

/**
 * What moved your portfolio, in Home's first drawing: the page as the server sent it, under the real stylesheet and
 * the real early script, before any of the app's own files have run. Only the browser knows what is owned, so the card
 * is sent to everyone: a row for each name is there from the start for someone who owns something, and for anyone else
 * neither the card nor its cell takes any. A real browser, because only one applies the stylesheet.
 */
const cell = '[data-home-widgets] [data-widget="moved"]';
const holder = READERS.find((reader) => reader.who === 'someone who finished setup')!;
const others = READERS.filter((reader) => reader !== holder);

for (const width of [320, 1280]) {
  test(`What moved has a row for the one name someone owns in the first drawing at ${width}`, async ({ browser }) => {
    const { page, close } = await openHome(browser, holder, width, 'solo');
    const card = page.locator(cell);
    await expect(card).toBeVisible();
    await expect(card.getByRole('heading', { name: 'What moved your portfolio' })).toBeVisible();
    await expect(card.locator('[data-skeleton]').filter({ visible: true })).toHaveCount(1);
    await expect(card.locator('[data-foot-line]').filter({ visible: true })).toHaveCount(1);
    await close();
  });

  for (const reader of others) {
    test(`What moved takes no room, and its cell no gap, in the first drawing for ${reader.who} at ${width}`, async ({ browser }) => {
      const { page, close } = await openHome(browser, reader, width, 'solo');
      // Sent all the same: it is the stylesheet that takes it away.
      await expect(page.locator(cell)).toHaveCount(1);
      expect(await page.locator(cell).evaluate((sent) => sent.getBoundingClientRect().height)).toBe(0);
      await expect(page.locator(cell)).toBeHidden();
      await close();
    });
  }
}
