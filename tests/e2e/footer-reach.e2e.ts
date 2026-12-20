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
    await page.goto(path);
    const bar = page.getByRole('navigation', { name: 'Primary' });
    await expect(bar).toBeVisible();
    const footer = page.locator('footer').last();
    await expect(footer).toBeAttached();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForFunction(() => Math.ceil(window.scrollY + window.innerHeight) >= document.documentElement.scrollHeight - 1);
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
