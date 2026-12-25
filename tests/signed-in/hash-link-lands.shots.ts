import { expect, started, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * A link to a part of another page, pressed inside the app: "Watchlist" in a holding's alert sheet on Portfolio, which
 * goes to the form for adding a name (/watchlist#watch-rule). The reader must arrive at the form, not at the top.
 *
 * THIS MAY FAIL, AND THAT IS THE ANSWER IT IS HERE FOR (26 Dec 2026). Read in the code of Next.js 15, and not proven on
 * 16: Next.js looks for the part once, as the new page is put up. While the loading screen is up the part is not there
 * yet, so it goes to the top and does not look again. A copied address is a different way in (components/HashLinkHistory).
 *
 * Chromium and Safari's engine each run this. The link is drawn only for someone signed in, so it is in this suite.
 */
// A pass on a second try would hide a fault that comes and goes.
test.describe.configure({ retries: 0 });

/** How long the new page's own answer takes, as on a phone. */
const ANSWER_MS = 500;
/** How far off the form may be and still count as arrived: a line that joins the page late moves it by less than this. */
const NEAR = 100;

for (const [width, height] of [[320, 800], [1280, 600]] as const) {
  test(`a link to the Watchlist's form, pressed on Portfolio, arrives at the form at ${width}`, async ({ page, browserName }) => {
    await page.setViewportSize({ width, height });
    await signIn(page, reader('alerts-reader@example.test'));
    await page.goto('/portfolio');
    const bell = page.getByRole('button', { name: 'Alerts for NVDA' }).filter({ visible: true }).first();
    await started(bell);
    await bell.click();
    const link = page.getByRole('dialog', { name: /^Alert me about/ }).getByRole('link', { name: 'Watchlist', exact: true });
    await expect(link).toHaveAttribute('href', '/watchlist#watch-rule');
    await started(link);

    // The alerts line joins the Watchlist above the form a moment later. It never comes here, so it cannot be what moved the form.
    await page.route('**/api/notifications', () => new Promise<void>(() => {}));
    await page.route((url) => url.pathname === '/watchlist' && url.search.includes('_rsc'), async (route) => {
      if (!route.request().headers()['next-router-prefetch']) await new Promise((done) => { setTimeout(done, ANSWER_MS); });
      await route.continue().catch(() => {});
    });
    // Kept on the page itself, so they are gone if the browser loaded the whole page again.
    await page.evaluate(() => {
      const seen = { loading: false };
      Object.assign(window, { hashLinkSeen: seen });
      const look = () => { seen.loading ||= document.querySelector('[data-testid="app-loading"]') !== null; };
      new MutationObserver(look).observe(document.documentElement, { childList: true, subtree: true });
    });

    await link.click();
    await expect.poll(() => { const { pathname, hash } = new URL(page.url()); return pathname + hash; }).toBe('/watchlist#watch-rule');
    const form = page.locator('#watch-rule');
    await expect(form).toBeVisible();
    await expect(page.getByTestId('app-loading')).toHaveCount(0);
    // Still for a second: whatever the app does about the # has been done.
    await page.evaluate(() => new Promise<void>((done) => {
      let last = scrollY;
      let since = performance.now();
      const look = (now: number) => {
        if (scrollY !== last) [last, since] = [scrollY, now];
        if (now - since > 1_000) done();
        else requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    }));
    await page.screenshot({ path: `signed-in-pictures/hash-link-lands/${width}-${browserName}.png` });

    const at = await form.evaluate((element) => {
      const top = () => Math.round(element.getBoundingClientRect().top);
      const landed = { top: top(), scrolled: Math.round(scrollY) };
      document.documentElement.scrollTo({ top: 0, behavior: 'instant' });
      const fromTheTop = top();
      element.scrollIntoView({ block: 'start', behavior: 'instant' });
      const seen = (window as unknown as { hashLinkSeen?: { loading: boolean } }).hashLinkSeen;
      return { ...landed, fromTheTop, wanted: top(), sameLoad: seen !== undefined, loadingScreen: seen?.loading ?? false };
    });
    const said = JSON.stringify(at);
    test.info().annotations.push({ type: 'where the form was', description: said });
    expect(at.sameLoad, `the app moved to the page itself, without loading it again: ${said}`).toBe(true);
    expect(at.fromTheTop - at.wanted, `the page is long enough to tell its top from the form: ${said}`).toBeGreaterThan(NEAR + 20);
    expect(Math.abs(at.top - at.wanted), `the reader arrived at the form, not at the top of the page: ${said}`).toBeLessThan(NEAR);
  });
}
