import { sampleAddresses } from './addresses';
import { appRoutes, DYNAMIC } from './routes';
import { asReturningVisitor, expect, expectNoCrash, test } from './support';

/**
 * Bugs found on the 7 Dec 2026 feature walk that are still open. Each entry is narrow on purpose:
 * delete it when the owning lane fixes the bug. See lyra-testing/2026-12-07-feature-walk.md.
 */
const KNOWN_ERRORS: Record<string, RegExp> = {
  '/awards': /React error #418|Hydration|did not match/i,
  '/emerging-winners': /React error #418|Hydration|did not match/i,
};
const KNOWN_SIDEWAYS_SCROLL = new Set<string>();

const routes = appRoutes().sort();

test('every dynamic route has a sample value', () => {
  expect(routes.filter((route) => route.includes('[') && !DYNAMIC[route])).toEqual([]);
});

// A page that is not there answers 200 and draws, so a test that opens one can pass for a week. Each is asked for here.
test('every sample address in the browser tests opens a real page', async ({ page, isMobile }) => {
  test.skip(isMobile, 'The server gives a phone the same page, so asking once is enough.');
  test.setTimeout(180_000);
  await asReturningVisitor(page);
  const samples = sampleAddresses(routes);
  expect(samples.length).toBeGreaterThan(routes.length / 2);
  const read = new Set(samples.map((sample) => sample.address));
  expect(Object.values(DYNAMIC).filter((address) => !read.has(address)), 'samples this check did not read').toEqual([]);
  const isThere = async (address: string) => {
    const answer = await page.request.get(address.split('#')[0], { timeout: 60_000 });
    return answer.status() < 400 && !(await answer.text()).includes('NEXT_HTTP_ERROR_FALLBACK;404');
  };
  expect(await isThere('/ipos/' + 'NO-SUCH-LISTING'), 'this check can still tell a page that is not there').toBe(false);
  const missing: string[] = [];
  for (const { address, usedIn } of samples) if (!(await isThere(address))) missing.push(`${address} (${usedIn.join(', ')})`);
  expect(missing, 'addresses that open no page').toEqual([]);
});

for (const route of routes) {
  test(`loads cleanly: ${route}`, async ({ page, problems, isMobile }) => {
    // /onboarding must be visited as a newcomer; everything else as someone already set up.
    if (!route.startsWith('/onboarding')) await asReturningVisitor(page);

    const response = await page.goto(DYNAMIC[route] ?? route);
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator('body')).not.toBeEmpty();
    // Let client components mount, fetch and hydrate before judging the console.
    await page.waitForTimeout(1500);
    await expectNoCrash(page);

    // Page speeds and error reports can name an element by its id or its classes, so neither may hold a share's name.
    const { inspected, namedAfterShares } = await page.evaluate(() => {
      const ofLinks = [...document.querySelectorAll('a[href^="/tickers/"]')].map((link) => decodeURIComponent(link.getAttribute('href')!.split(/[/?#]/)[2] ?? ''));
      const names = new Set(['NVDA', ...ofLinks.filter((name) => name.length > 1)].flatMap((name) => [name, name.replace(/[^A-Za-z0-9]/g, '-')]));
      const holds = (words: string) => [...names].some((name) => ` ${words.replace(/[^A-Za-z0-9.-]/g, ' ')} `.replace(/-/g, ' ').includes(` ${name.replace(/-/g, ' ')} `));
      const all = [...document.querySelectorAll('[id], [class]')].flatMap((el) => [el.id, el.getAttribute('class') ?? '']).filter(Boolean);
      return { inspected: all.length, namedAfterShares: [...new Set(all.filter(holds))] };
    });
    expect(inspected).toBeGreaterThan(0);
    expect(namedAfterShares, 'an id or a class holds the name of a share: use a number or useId()').toEqual([]);

    const known = KNOWN_ERRORS[route];
    expect(problems.filter((problem) => !known?.test(problem))).toEqual([]);

    if (isMobile && !KNOWN_SIDEWAYS_SCROLL.has(route)) {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, 'page scrolls sideways on a phone').toBeLessThanOrEqual(1);
    }
  });
}
