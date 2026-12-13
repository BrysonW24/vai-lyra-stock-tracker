import { asReturningVisitor, expect, test } from './support';

test.use({ viewport: { width: 768, height: 900 } });

for (const missingAfterReload of [false, true]) {
  test(`a stale page script ${missingAfterReload ? 'shows a reload notice after one retry' : 'recovers after one retry'}`, async ({ page }) => {
    await asReturningVisitor(page);
    let pageRequests = 0;
    let failedRequests = 0;
    let staleScript: string | undefined;

    page.on('request', (request) => {
      if (request.isNavigationRequest() && new URL(request.url()).pathname === '/radar') pageRequests += 1;
    });
    await page.route('**/_next/static/chunks/**/*.js*', (route) => {
      const path = new URL(route.request().url()).pathname;
      staleScript ??= path;
      if (path === staleScript && (failedRequests === 0 || missingAfterReload)) {
        failedRequests += 1;
        return route.fulfill({ status: 404, body: 'Missing script from previous deploy' });
      }
      return route.continue();
    });

    await page.goto('/radar', { waitUntil: 'commit' });
    await expect.poll(() => pageRequests).toBe(2);
    await page.waitForLoadState('load');

    const notice = page.locator('#lyra-updated');
    if (missingAfterReload) {
      await expect(notice).toContainText('Lyra could not load part of this page');
      await expect(notice.getByRole('button', { name: 'Reload', exact: true })).toBeVisible();
      expect(failedRequests).toBeGreaterThanOrEqual(2);
    } else {
      await expect(page.getByRole('heading', { level: 1, name: 'Signal Radar' })).toBeVisible();
      await expect(notice).toHaveCount(0);
      expect(failedRequests).toBe(1);
    }
    expect(pageRequests).toBe(2);
    expect(await page.evaluate(() => sessionStorage.getItem('lyra:chunk-reload-count'))).toBe('1');
  });
}
