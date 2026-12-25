import { asReturningVisitor, expect, test } from './support';

/**
 * Walk 20 Dec (Lyra-walk, fault 2): at 375 the site footer sat behind the fixed tab bar even at full
 * scroll (footer 718-812px, bar from 740px), so its Disclaimer and Support links could not be
 * reached. At full scroll the footer must end above the bar, with both links tappable.
 */
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

for (const path of ['/', '/account', '/radar']) {
  test(`${path} at 375: the footer clears the tab bar at full scroll`, async ({ page }) => {
    await asReturningVisitor(page);
    // A first visit opens the Quick tour on Home, and the tour holds the page still: when it opened before the scroll
    // below had ended, the foot was never reached (13 of the E2E runs of 24 and 25 Dec passed only on a second try; the
    // picture kept by run 51767226109 shows the tour's card over Home). This test is about the footer.
    await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
    await page.goto(path);
    const bar = page.getByRole('navigation', { name: 'Primary' });
    await expect(bar).toBeVisible();
    const footer = page.locator('footer').last();
    await expect(footer).toBeAttached();
    // Home's lower cards arrive after the page opens, so one scroll can land short of an end that then moves away, and
    // waiting for it never ends. Scroll again at each look, and go on once the page is the same length twice running
    // and the screen is at its end.
    await page.waitForFunction(() => {
      const kept = window as Window & { lengthLastSeen?: number };
      const length = document.documentElement.scrollHeight;
      const settled = kept.lengthLastSeen === length;
      kept.lengthLastSeen = length;
      window.scrollTo(0, length);
      return settled && Math.ceil(window.scrollY + window.innerHeight) >= length - 1;
    }, undefined, { polling: 250 });
    const gap = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Primary"]')!.getBoundingClientRect();
      const foot = Array.from(document.querySelectorAll('footer')).pop()!.getBoundingClientRect();
      return Math.round(nav.top - foot.bottom);
    });
    expect(gap).toBeGreaterThanOrEqual(0);
    for (const name of ['Disclaimer', 'Support']) {
      const link = footer.getByRole('link', { name });
      const box = (await link.boundingBox())!;
      const top = await bar.evaluate((el) => el.getBoundingClientRect().top);
      expect(box.y + box.height).toBeLessThanOrEqual(top);
    }
  });
}
