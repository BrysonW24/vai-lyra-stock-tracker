import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * Back pressed while the next page is still loading. The reader goes back at once, and the page they left comes
 * in late: it must not take the place of the page they went back to. The last case uses a # link first, whose
 * history entry the browser makes itself (see back-after-hash.e2e.ts).
 */
// It comes and goes, so a pass on a second try would hide it.
test.describe.configure({ retries: 0 });

/**
 * Holds back one page's own answer until it is let go, as a slow line does. What was fetched ahead of the press is left
 * alone. Not a timer: on a busy machine a timed answer can arrive before the loading screen has been looked for.
 */
async function slow(page: Page, path: string) {
  let letGo = () => {};
  const held = new Promise<void>((go) => { letGo = go; });
  await page.route((url) => url.pathname === path && url.search.includes('_rsc'), async (route) => {
    if (!route.request().headers()['next-router-prefetch']) await held;
    await route.continue().catch(() => {});
  });
  return letGo;
}
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
/** The page has had thirty frames to put on screen whatever has just arrived. */
const drawn = (page: Page) => page.evaluate(() => new Promise<void>((done) => {
  let left = 30;
  const next = () => { left -= 1; if (left) requestAnimationFrame(next); else done(); };
  next();
}));

for (const [from, title, to, late, hash] of [
  ['/radar', "Today's scan", '/', 'Home', ''],
  ['/updates', 'Updates', '/portfolio', 'Portfolio', ''],
  ['/radar', "Today's scan", '/', 'Home', '#main'],
] as const) {
  test(`Back from ${to} while it loads stays on ${from}${hash} when it comes in late`, async ({ page }) => {
    await asReturningVisitor(page);
    // Next fetches a link's outline ahead of the press, and draws the loading screen at once only for a link it has the
    // outline of. A press before that waits on the old page for the answer, and never draws the loading screen.
    const outline = page.waitForResponse((response) => new URL(response.url()).pathname === to
      && Boolean(response.request().headers()['next-router-prefetch']) && response.ok());
    await page.goto(from);
    await expect(heading(page, title)).toBeVisible();
    // React puts its own keys on a node once it has taken it over: before that a link loads the whole page.
    await page.waitForFunction(() => Object.keys(document.querySelector('main') ?? {}).some((key) => key.startsWith('__react')));
    await (await outline).finished();
    await drawn(page);
    if (hash) {
      await page.getByRole('link', { name: 'Skip to content' }).focus();
      await page.keyboard.press('Enter');
      await expect.poll(() => new URL(page.url()).hash).toBe(hash);
    }
    const letGo = await slow(page, to);
    const answer = page.waitForResponse((response) => new URL(response.url()).pathname === to
      && response.url().includes('_rsc') && !response.request().headers()['next-router-prefetch']);

    await page.locator(`a[href="${to}"]:visible`).first().click();
    await expect.poll(() => new URL(page.url()).pathname).toBe(to);
    await expect(page.getByTestId('app-loading')).toBeVisible();
    await page.goBack();
    await expect(heading(page, title)).toBeVisible();

    letGo();
    await (await answer).finished();
    await drawn(page);
    expect(new URL(page.url()).pathname + new URL(page.url()).hash).toBe(from + hash);
    await expect(heading(page, title)).toBeVisible();
    await expect(heading(page, late)).toHaveCount(0);

    // The page they left is still there to go forward to, and Back still returns.
    await page.goForward();
    await expect(heading(page, late)).toBeAttached();
    await page.goBack();
    await expect(heading(page, title)).toBeVisible();
    await expect(heading(page, late)).toHaveCount(0);
  });
}
