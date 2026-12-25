import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * Leaving a page stops the files it was still fetching, and Safari's engine reports each one as failed. The page used
 * to take that for a file removed by a release and reload itself, so the reader landed back on the page they had left.
 * Run in Chrome's engine and in Safari's (playwright.config.ts). A file that has really gone still reloads the page once.
 */
const visits = (page: Page) => {
  const seen: string[] = [];
  page.on('request', (request) => { if (request.isNavigationRequest()) seen.push(new URL(request.url()).pathname); });
  return seen;
};
const reloads = (page: Page) => page.evaluate(() => sessionStorage.getItem('lyra:chunk-reload-count'));

/** Watchlist, with one more of its files asked for and never arriving. The server still has that file. */
async function onWatchlistWithAFileOnItsWay(page: Page) {
  let asked = 0;
  await page.route((url) => url.searchParams.has('held'), (route) => {
    if (route.request().method() === 'HEAD') return route.continue();
    asked += 1;
  });
  await page.goto('/watchlist');
  await page.evaluate(() => {
    const own = document.querySelector<HTMLScriptElement>('script[src*="/_next/static/chunks/"]')!;
    const file = document.createElement('script');
    file.src = `${own.src.split('?')[0]}?held`;
    document.head.append(file);
  });
  await expect.poll(() => asked).toBe(1);
}

for (const says of [true, false]) test(`leaving while a page file is still on its way opens the page that was chosen, however slow it is${says ? '' : ', when the browser never says the page is being left'}`, async ({ page }) => {
  await asReturningVisitor(page);
  // An iPhone may not send this. Put here first, it hides the signal from the page.
  if (!says) await page.addInitScript(() => window.addEventListener('beforeunload', (event) => event.stopImmediatePropagation()));
  const seen = visits(page);
  await page.route((url) => url.pathname === '/portfolio', async (route) => {
    if (route.request().isNavigationRequest()) await new Promise((done) => setTimeout(done, 5000));
    await route.continue();
  });
  await onWatchlistWithAFileOnItsWay(page);

  const visit = page.goto('/portfolio');
  await page.waitForTimeout(4200);
  await expect(page.locator('#lyra-updated'), 'no bar over a page that is being left').toHaveCount(0);
  await visit;
  await page.waitForTimeout(1000);
  expect(new URL(page.url()).pathname).toBe('/portfolio');
  expect(seen).toEqual(['/watchlist', '/portfolio']);
  expect(await reloads(page)).toBeNull();
});

test('a visit that never happens leaves the page up, and it says a file did not load', async ({ page }, { project }) => {
  test.skip(project.name !== 'safari', "only Safari's engine stops a page's files before the next page has answered");
  await asReturningVisitor(page);
  const seen = visits(page);
  // "No content" keeps a reader where they are.
  await page.route((url) => url.pathname === '/portfolio', (route) => (route.request().isNavigationRequest() ? route.fulfill({ status: 204 }) : route.continue()));
  await onWatchlistWithAFileOnItsWay(page);

  await page.goto('/portfolio').catch(() => {});
  await expect(page.locator('#lyra-updated')).toContainText('Lyra could not load part of this page', { timeout: 30_000 });
  expect(new URL(page.url()).pathname).toBe('/watchlist');
  expect(seen).toEqual(['/watchlist', '/portfolio']);
});

test('a page that lost a file to a bad connection, and is not being left, still says so', async ({ page }) => {
  await asReturningVisitor(page);
  const seen = visits(page);
  // The connection drops this one file. The server still has it.
  await page.route((url) => url.searchParams.has('lost'), (route) => (route.request().method() === 'HEAD' ? route.continue() : route.abort('connectionreset')));
  await page.goto('/watchlist');
  await page.evaluate(() => {
    const own = document.querySelector<HTMLScriptElement>('script[src*="/_next/static/chunks/"]')!;
    const file = document.createElement('script');
    file.src = `${own.src.split('?')[0]}?lost`;
    document.head.append(file);
  });

  const bar = page.locator('#lyra-updated');
  await expect(bar).toContainText('Lyra could not load part of this page', { timeout: 30_000 });
  expect(seen, 'it never reloads by itself for a file the server still has').toEqual(['/watchlist']);
  await bar.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect.poll(() => seen).toEqual(['/watchlist', '/watchlist']);
});

test('a page file that has gone after a release still reloads the page once', async ({ page }) => {
  await asReturningVisitor(page);
  const seen = visits(page);
  let gone: string | undefined;
  await page.route('**/_next/static/chunks/**/*.js*', (route) => {
    const path = new URL(route.request().url()).pathname;
    gone ??= path;
    return path === gone && seen.length === 1 ? route.fulfill({ status: 404, body: 'Gone' }) : route.continue();
  });

  await page.goto('/radar', { waitUntil: 'commit' });
  await expect.poll(() => seen).toEqual(['/radar', '/radar']);
  await expect(page.getByRole('heading', { level: 1, name: "Today's scan" })).toBeVisible();
  await page.waitForTimeout(1000);
  expect(seen).toEqual(['/radar', '/radar']);
  expect(await reloads(page)).toBe('1');
  await expect(page.locator('#lyra-updated')).toHaveCount(0);
});
