import { asReturningVisitor, expect, test } from './support';

/**
 * The radar at 320px, measured in a browser: the ten filter chips scroll sideways inside their own
 * row while the page itself never slides, and each phone row shows the price whole beside the name.
 */
test('/radar filter chips scroll in their row at 320px and the page does not slide', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await asReturningVisitor(page);
  await page.goto('/radar');
  const chips = page.getByRole('group', { name: 'Filter the radar' });
  await expect(chips).toBeVisible();
  await expect(chips.getByRole('button')).toHaveCount(10);

  const row = await chips.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth, overflow: getComputedStyle(el).overflowX }));
  expect(row.overflow).toBe('auto');
  expect(row.scroll, 'the chips are wider than the row, so the row must scroll').toBeGreaterThan(row.client);

  const last = chips.getByRole('button').last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  const after = await page.evaluate(() => ({ x: window.scrollX, scroll: document.documentElement.scrollWidth, client: document.documentElement.clientWidth }));
  expect(after.x, 'the page slid sideways').toBe(0);
  expect(after.scroll, `page is ${after.scroll}px wide in a ${after.client}px window`).toBeLessThanOrEqual(after.client);
});

test('/radar phone rows show the price whole beside the name at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await asReturningVisitor(page);
  await page.goto('/radar');
  // The whole price span (its hidden "Price " label is a 1px screen-reader box, so it is never the one measured).
  const prices = page.locator('[data-view="list"] button [data-price]');
  await expect(prices.first()).toBeVisible();
  const fits = await prices.evaluateAll((els) =>
    els.slice(0, 10).map((el) => {
      const box = el.getBoundingClientRect();
      const row = (el.closest('button') as HTMLElement).getBoundingClientRect();
      return { text: el.textContent, fits: el.scrollWidth <= el.clientWidth + 0.5 && box.right <= row.right + 0.5, height: row.height };
    }),
  );
  for (const price of fits) {
    expect(price.fits, `${price.text} is cut`).toBe(true);
    expect(price.height).toBeGreaterThanOrEqual(44);
  }
});
