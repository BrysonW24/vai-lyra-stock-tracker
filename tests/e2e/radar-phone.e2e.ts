import { asReturningVisitor, expect, test } from './support';

/**
 * The radar at 320px, measured in a browser: filters open behind one disclosure, fit the page,
 * and each phone row shows the price whole beside the name.
 */
test('/radar phone filters open without making the page slide at 320px', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await asReturningVisitor(page);
  await page.goto('/radar');
  const disclosure = page.locator('[data-mobile-filters]');
  await expect(disclosure).toBeVisible();
  await expect(disclosure).not.toHaveAttribute('open');
  const chips = disclosure.getByRole('group', { name: 'Filter the radar on a phone' });
  await expect(chips).toBeHidden();
  await disclosure.locator('summary').click();
  await expect(chips).toBeVisible();
  await expect(chips.getByRole('button')).toHaveCount(10);

  const fits = await chips.getByRole('button').evaluateAll((els) => els.map((el) => {
    const box = el.getBoundingClientRect();
    const pageWidth = document.documentElement.clientWidth;
    return { label: el.textContent, left: box.left, right: box.right, pageWidth };
  }));
  for (const control of fits) {
    expect(control.left, `${control.label} starts outside the page`).toBeGreaterThanOrEqual(0);
    expect(control.right, `${control.label} ends outside the page`).toBeLessThanOrEqual(control.pageWidth);
  }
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
