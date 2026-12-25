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

test('leaving while a page file is still on its way opens the page that was chosen', async ({ page }) => {
  await asReturningVisitor(page);
  const seen = visits(page);
  const isHeld = (url: URL) => url.searchParams.has('held');
  let asked = 0;
  // The file never arrives, but the server still has it. The next page takes a moment, as a real one does.
  await page.route(isHeld, (route) => {
    if (route.request().method() === 'HEAD') return route.continue();
    asked += 1;
  });
  await page.route((url) => url.pathname === '/portfolio', async (route) => {
    if (route.request().isNavigationRequest()) await new Promise((done) => setTimeout(done, 700));
    await route.continue();
  });

  await page.goto('/watchlist');
  await page.evaluate(() => {
    const own = document.querySelector<HTMLScriptElement>('script[src*="/_next/static/chunks/"]')!;
    const file = document.createElement('script');
    file.src = `${own.src.split('?')[0]}?held`;
    document.head.append(file);
  });
  await expect.poll(() => asked).toBe(1);

  await page.goto('/portfolio');
  await page.waitForTimeout(1000);
  expect(new URL(page.url()).pathname).toBe('/portfolio');
  expect(seen).toEqual(['/watchlist', '/portfolio']);
  expect(await reloads(page)).toBeNull();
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
