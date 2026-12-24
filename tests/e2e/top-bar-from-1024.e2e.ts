import { asReturningVisitor, expect, test } from './support';

/**
 * The daily (Simple) view has one laptop bar, with its sections as words, from 1024 up. It used to change at 1280, so
 * a laptop window under that got an older bar and the phone's bottom menu. Run in Chrome's engine and in Safari's
 * (playwright.config.ts), with touch, and with the scan mark at its widest.
 */
const LONGEST_MARKS = ['Scanned 59 minutes ago', 'Scan SKIPPED'];

for (const width of [1024, 1180, 1279]) {
  test(`at ${width} the bar has its words, fits, and the bottom menu is gone`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await asReturningVisitor(page);
    await page.goto('/watchlist');
    const header = page.locator('header').first();
    const sections = header.getByRole('navigation', { name: 'Sections' });
    for (const word of ['Home', 'Watchlist', 'Portfolio', 'Updates', 'Ask', 'Explore']) await expect(sections.getByText(word, { exact: true })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Primary' })).toBeHidden();

    for (const words of LONGEST_MARKS) {
      const at = await header.evaluate((root, mark) => {
        const row = root.querySelector('input')!.closest('.relative.flex')!.parentElement!;
        root.querySelector('[data-test-mark]')?.remove();
        const pill = document.createElement('span');
        pill.dataset.testMark = '';
        pill.className = 'hidden items-center gap-1.5 whitespace-nowrap rounded-cell border border-positive/40 px-2 py-1.5 text-xs font-medium sm:flex';
        pill.innerHTML = `<span class="inline-flex h-2 w-2 rounded-full bg-positive"></span><span>${mark}</span>`;
        root.querySelector('nav')!.after(pill);
        const pressed = [...root.querySelectorAll<HTMLElement>('a[href], button')].map((el) => el.getBoundingClientRect()).filter((box) => box.width > 0);
        return {
          row: row.scrollWidth - row.clientWidth,
          page: document.documentElement.scrollWidth - innerWidth,
          search: root.querySelector('input')!.getBoundingClientRect().width,
          small: pressed.filter((box) => box.width < 43.5 || box.height < 43.5).length,
        };
      }, words);
      expect(at.row, `nothing pushed past the bar with "${words}"`).toBeLessThanOrEqual(1);
      expect(at.page, 'the page does not scroll sideways').toBeLessThanOrEqual(0);
      expect(at.search, 'room to type a ticker').toBeGreaterThanOrEqual(120);
      expect(at.small, 'press areas under 44').toBe(0);
    }

    // The way to Full leaves the bar, so the account menu carries it.
    await header.getByRole('button', { name: 'Account menu' }).click();
    // Its button, not the word: the first-visit note says "Full" too, and is hidden with the bar's own switch.
    const full = page.getByRole('button', { name: 'Full', exact: true });
    await expect(full).toHaveCount(1);
    await expect(full).toBeVisible();
  });
}

test('under 1024 the bottom menu stays, and Full view keeps it until its side rail at 1280', async ({ page }) => {
  await asReturningVisitor(page);
  await page.setViewportSize({ width: 1023, height: 800 });
  await page.goto('/watchlist');
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
  await expect(page.locator('header').first().getByRole('navigation', { name: 'Sections' })).toBeHidden();

  await page.context().addCookies([{ name: 'lyra_view', value: 'full', domain: 'localhost', path: '/' }]);
  await page.setViewportSize({ width: 1279, height: 800 });
  await page.goto('/watchlist');
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(page.getByRole('navigation', { name: 'Primary' })).toBeHidden();
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible();
});
