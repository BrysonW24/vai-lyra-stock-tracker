import { asReturningVisitor, expect, test } from './support';

/**
 * Row 512, the phone sweep of 61 routes. It found /small-caps with 77 of 102 targets under 44px and
 * /whats-new 174,402px tall. Both are fixed on main: the coarse-pointer hit area in globals.css plus
 * the TAP classes give every small-caps control 44px on a touch screen, and /whats-new shows the
 * latest five releases with the rest behind "Show older" (as learn-whats-new.html draws it, 20 Dec).
 * This holds both, in a real browser with touch on, because jsdom lays nothing out.
 */
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

test('phone sweep: every /small-caps control has a 44px target on a touch screen', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/small-caps');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches)).toBe(true);

  const small = await page.evaluate(() => {
    const selector = 'main a[href], main button, main summary, main select, main [role="tab"], main [role="switch"], main input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])';
    return Array.from(document.querySelectorAll<HTMLElement>(selector))
      .map((element) => {
        const box = element.getBoundingClientRect();
        if (box.width === 0 || box.height === 0) return null;
        // The coarse-pointer rule grows the target with an absolutely placed ::after, not the box.
        const after = getComputedStyle(element, '::after');
        const grown = after.content !== 'none' && after.position === 'absolute';
        const width = Math.max(box.width, grown ? parseFloat(after.width) || 0 : 0);
        const height = Math.max(box.height, grown ? parseFloat(after.height) || 0 : 0);
        const label = (element.getAttribute('aria-label') ?? element.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 40);
        return width < 43.5 || height < 43.5 ? `${element.tagName.toLowerCase()} "${label}" ${Math.round(width)}x${Math.round(height)}` : null;
      })
      .filter((entry): entry is string => entry !== null);
  });
  expect(small, 'controls with a target under 44px').toEqual([]);
});

test('phone sweep: /whats-new opens on the latest releases, not all of them', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/whats-new');
  const older = page.getByRole('button', { name: /^Show older/ });
  await expect(older).toBeVisible();

  // One list item a release, in the Releases card (the newest five, then the older ones it opens).
  const releases = page.locator('main section[aria-label="Releases"] li');
  expect(await releases.count()).toBeLessThanOrEqual(5);
  // Five releases, however long their notes, is a long page; every release at once was 174,402px.
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(20_000);

  // The rest are still there, 25 at a time.
  const before = await releases.count();
  await older.click();
  await expect.poll(() => releases.count()).toBeGreaterThan(before);
});
