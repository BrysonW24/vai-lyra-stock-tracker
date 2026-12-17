import { asReturningVisitor, expect, test } from './support';

/**
 * Signed in with live data, the header carries the scan pill ("Scanned 59 minutes ago" at its
 * longest) and the alert badge ("Briefs only" at its longest). On 18 Dec the production bar at
 * 640px with touch ran 31px past the screen and the whole page scrolled sideways; at 768 with touch
 * it was about 30px over. CI runs in demo mode, where Solo shows neither, so this puts both in at
 * their longest, built from the live pill's own classes, and checks nothing leaves the screen.
 */
for (const width of [640, 767, 768, 1023, 1024]) {
  test.describe(`${width}px with touch, signed in with live data`, () => {
    test.use({ viewport: { width, height: 900 }, hasTouch: true });

    test(`the header fits at ${width} with the scan pill at its longest`, async ({ page }) => {
      await asReturningVisitor(page);
      await page.goto('/radar');
      const header = page.locator('header').first();
      await expect(header.getByRole('textbox', { name: 'Search a ticker' })).toBeVisible();

      const measured = await header.evaluate((root) => {
        const input = root.querySelector('input')!;
        const search = input.closest('.relative.flex')!;
        const row = search.parentElement!;
        if (!root.querySelector('[title^="Alert scan finished"]')) {
          const pill = document.createElement('span');
          pill.title = 'Alert scan finished 59 minutes ago';
          pill.className = 'hidden items-center gap-1.5 rounded-cell border border-positive/40 bg-positive-tint px-2 py-1.5 text-xs font-medium text-positive sm:flex';
          pill.innerHTML =
            '<span class="inline-flex h-2 w-2 rounded-full bg-positive"></span>' +
            '<span class="sm:max-lg:hidden">Scanned</span>' +
            '<span class="inline-block min-w-[5.25rem] whitespace-nowrap">59 minutes ago</span>';
          search.after(pill);
        }
        // Solo's badge says "Solo"; a signed-in account's longest word is "Briefs only".
        const badge = root.querySelector<HTMLElement>('button[title^="Solo"]');
        const word = badge ? [...badge.childNodes].reverse().find((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim()) : null;
        if (word) word.textContent = 'Briefs only';
        return {
          rowWidth: row.clientWidth,
          rowScroll: row.scrollWidth,
          pageOverflow: document.documentElement.scrollWidth - innerWidth,
          searchWidth: input.getBoundingClientRect().width,
        };
      });
      expect(measured.rowScroll, 'nothing in the header is pushed past its edge').toBeLessThanOrEqual(measured.rowWidth + 1);
      expect(measured.pageOverflow, 'the page does not scroll sideways').toBeLessThanOrEqual(0);
      expect(measured.searchWidth, 'the search input has room to type in').toBeGreaterThanOrEqual(80);
    });
  });
}
