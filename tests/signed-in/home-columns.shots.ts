import type { Page } from '@playwright/test';
import { expect, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * The page is sent in parts, and a card still on its way holds only a <template>. Read then, Home has cards missing. That is
 * the likely reason a quick second visit read a phone with no Telegram card, in both engines (run 51776518047), so each
 * reading waits for every part.
 */
const allSent = (page: Page) => expect(page.locator('[data-home-widgets] template')).toHaveCount(0);

/**
 * Home's two columns on a laptop (lyra-draw-7's look at batch 36, 25 Dec): the left one ended at Your alerts and left
 * about 650px blank beside Lyra on Telegram, Biggest moves and New this week. Telegram is on the left now. A reader
 * with Telegram connected and alerts on is the one who has every card, so their Home is the one measured, in the
 * build with accounts, in both engines.
 */
test('Home at 1280 ends its two columns near each other, each in the phone order', async ({ page, browserName }) => {
  await signIn(page, reader('alerts-reader@example.test'));
  // The phone order is read from the page itself, on a phone, so a card added to Home needs no change here.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  await expect(page.locator('[data-home-widgets] [data-widget="new-this-week"]')).toContainText('New this week');
  await allSent(page);
  const PHONE = await page.evaluate(() =>
    [...document.querySelectorAll('[data-home-widgets] [data-widget]')].filter((card) => card.getBoundingClientRect().height > 0).map((card) => card.getAttribute('data-widget')),
  );
  expect(PHONE, 'the phone shows the cards this test is about').toEqual(expect.arrayContaining(['watching', 'telegram', 'setups', 'movers', 'new-this-week', 'coming-up', 'alerts']));
  expect(new Set(PHONE).size, 'no card is on the phone twice').toBe(PHONE.length);
  // Lyra's order since 25 Dec: your own money, what needs you, then the opportunities, ahead of the market.
  expect(PHONE.slice(0, 3), 'Ones to watch is third on a phone').toEqual(['book', 'needs-you', 'setups']);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/');
  await expect(page.locator('[data-home-wide]')).toBeVisible({ timeout: 30_000 });
  const left = page.locator('[data-home-stack="left"]');
  const right = page.locator('[data-home-stack="right"]');
  await expect(left).toBeVisible();
  await expect(right).toBeVisible();
  // New this week arrives after the page: measured once it has its words.
  await expect(right.locator('[data-widget="new-this-week"]')).toContainText('New this week');

  await allSent(page);
  const read = () =>
    page.evaluate(() => {
      const stack = (side: string) => {
        const box = document.querySelector(`[data-home-stack="${side}"]`)!;
        const cards = [...box.querySelectorAll(':scope > [data-widget]')].filter((card) => card.getBoundingClientRect().height > 0);
        return { ids: cards.map((card) => card.getAttribute('data-widget')), bottom: Math.max(...cards.map((card) => card.getBoundingClientRect().bottom + window.scrollY)), tallest: Math.max(...cards.map((card) => card.getBoundingClientRect().height)), heights: cards.map((card) => `${card.getAttribute('data-widget')} ${Math.round(card.getBoundingClientRect().height)}`).join(', ') };
      };
      return { left: stack('left'), right: stack('right') };
    });
  const first = await read();
  // Read top to bottom, each column is in the order a phone shows the cards.
  for (const side of [first.left, first.right]) {
    expect(side.ids.length).toBeGreaterThan(0);
    expect(side.ids).toEqual(PHONE.filter((id) => side.ids.includes(id)));
  }
  expect(first.left.ids).toContain('telegram');
  // About 305px tall whatever it says, and what brings the left column down to the right one for a reader who owns something.
  expect(first.left.ids).toContain('moved');
  // Near each other: the blank beside the longer column is less than the smallest move could close, a short card's
  // height. It was about 650px.
  const blank = Math.abs(first.left.bottom - first.right.bottom);
  // Each card's height is in the message, so a red says which card to move.
  expect(blank, `left ends at ${first.left.bottom} (${first.left.heights}), right at ${first.right.bottom} (${first.right.heights})`).toBeLessThan(200);

  // Nothing changes size once drawn.
  await page.waitForTimeout(800);
  expect(await read()).toEqual(first);
  await page.screenshot({ path: `signed-in-pictures/home-columns/home-1280-${browserName}.png`, fullPage: true });
});
