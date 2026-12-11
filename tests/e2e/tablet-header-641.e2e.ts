import { asReturningVisitor, expect, test } from './support';

/**
 * Row 641: on a tablet the header looked tiny - Simple/Full 24px, a 31px button, the search 17px.
 * The coarse-pointer rule in globals.css does give the buttons and links a 44px hit area at every
 * width; the walk measured their boxes. The real fault was the search: at 768 (and 640) the logo,
 * scan chip, view switch and icons left it 1px wide. This holds both in a real browser with touch on.
 */
for (const viewport of [
  { width: 640, height: 900 },
  { width: 768, height: 1024 },
  { width: 1024, height: 800 },
]) {
  test.describe(`${viewport.width}px with touch`, () => {
    test.use({ viewport, hasTouch: true });

    test(`header at ${viewport.width}: a usable search, 44px targets, nothing pushed off`, async ({ page }) => {
      await asReturningVisitor(page);
      await page.goto('/radar');
      const header = page.locator('header').first();
      const search = header.getByRole('textbox', { name: 'Search a ticker' });
      await expect(search).toBeVisible();
      expect(await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches)).toBe(true);

      const measured = await header.evaluate((root) => {
        const input = root.querySelector('input')!;
        const row = input.closest('.relative.flex')!.parentElement!;
        const small: string[] = [];
        for (const element of Array.from(root.querySelectorAll<HTMLElement>('a[href], button, input:not([type="hidden"]), [role="tab"], [role="switch"]'))) {
          const box = element.getBoundingClientRect();
          if (box.width === 0 || box.height === 0) continue;
          const after = getComputedStyle(element, '::after');
          const grown = after.content !== 'none' && after.position === 'absolute';
          const width = Math.max(box.width, grown ? parseFloat(after.width) || 0 : 0);
          const height = Math.max(box.height, grown ? parseFloat(after.height) || 0 : 0);
          // The search box is wide on purpose; only its height is a touch target here.
          const tooSmall = element === input ? height < 43.5 : width < 43.5 || height < 43.5;
          if (tooSmall) small.push(`${element.getAttribute('aria-label') ?? element.textContent?.trim()} ${Math.round(width)}x${Math.round(height)}`);
        }
        return {
          searchWidth: input.getBoundingClientRect().width,
          rowWidth: row.clientWidth,
          rowScroll: row.scrollWidth,
          small,
        };
      });
      expect(measured.searchWidth, 'the search input has room to type in').toBeGreaterThanOrEqual(80);
      expect(measured.rowScroll, 'nothing in the header is pushed past its edge').toBeLessThanOrEqual(measured.rowWidth + 1);
      expect(measured.small, 'header targets under 44px').toEqual([]);
    });
  });
}
