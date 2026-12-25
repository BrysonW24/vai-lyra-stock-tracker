import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * Home on a laptop that has drawn Lyra before: the two columns are in the page the server sends, and no card is taken
 * down and built again once the app starts. Run in Chrome's engine and in Safari's (playwright.config.ts), since only
 * a browser shows what is in the first drawing and what happens to it after.
 */
test.use({ viewport: { width: 1280, height: 900 }, isMobile: false, hasTouch: false });

declare global {
  interface Window {
    cardsTakenDown?: Element[];
  }
}

/** From before the page's first byte is drawn, keep every card that is taken out of it. */
const watchCards = (page: Page) =>
  page.addInitScript(() => {
    window.localStorage.setItem('lyra.tourSeen', 'true');
    window.cardsTakenDown = [];
    new MutationObserver((changes) => {
      for (const change of changes) {
        for (const node of change.removedNodes) {
          if (!(node instanceof Element)) continue;
          // The card itself, or every card inside a part that was thrown away whole (a stack, a row).
          if (node.matches('[data-widget]')) window.cardsTakenDown!.push(node);
          window.cardsTakenDown!.push(...node.querySelectorAll('[data-widget]'));
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });

/** The cards that were drawn and are no longer on the page: a card that only moved is still on it. */
const cardsLost = (page: Page) => page.evaluate(() => window.cardsTakenDown!.filter((card) => !card.isConnected).map((card) => card.getAttribute('data-widget')));

/** Home, once the app has started: Customise only opens then. */
async function openHome(page: Page) {
  const response = await page.goto('/');
  const sent = await response!.text();
  await page.getByRole('button', { name: 'Customise', exact: true }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.locator('[data-home-wide]')).toBeAttached();
  return sent;
}

test('with the width noted, Home is sent in two columns and keeps every card it drew', async ({ page }) => {
  await asReturningVisitor(page);
  await page.context().addCookies([{ name: 'lyra_wide', value: '1', domain: 'localhost', path: '/' }]);
  await watchCards(page);
  const sent = await openHome(page);
  expect(sent, 'the page as the server sent it').toContain('data-home-wide="true"');
  expect(await cardsLost(page)).toEqual([]);
});

test('with no note yet, Home still reaches two columns, and the app writes the note for next time', async ({ page }) => {
  await asReturningVisitor(page);
  await watchCards(page);
  const sent = await openHome(page);
  expect(sent, 'the page as the server sent it').not.toContain('data-home-wide="true"');
  // The one redraw this visit: the cards drawn in one column are taken down for the two.
  expect((await cardsLost(page)).length).toBeGreaterThan(0);
  const note = (await page.context().cookies()).find((cookie) => cookie.name === 'lyra_wide');
  expect(note?.value).toBe('1');
});
