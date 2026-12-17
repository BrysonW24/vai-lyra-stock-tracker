import { asReturningVisitor, expect, test } from './support';

/** The compiled Tailwind preflight selector used to win over the generic rule in both themes. */
test('trade examples use the theme token while explicit placeholder classes keep their colour', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/trades');
  await page.getByRole('button', { name: 'Log a trade' }).click();
  const symbol = page.getByPlaceholder('e.g. NVDA');
  await expect(symbol).toBeVisible();
  const search = page.getByPlaceholder('Search ticker');
  await expect(search).toBeVisible();
  for (const [theme, expected, override] of [
    ['dark', 'rgb(125, 139, 153)', 'rgb(147, 161, 176)'],
    ['light', 'rgb(95, 110, 118)', 'rgb(79, 94, 102)'],
  ] as const) {
    await page.evaluate((value) => {
      if (value === 'light') document.documentElement.setAttribute('data-theme', 'light');
      else document.documentElement.removeAttribute('data-theme');
    }, theme);
    for (const placeholder of ['e.g. NVDA', 'e.g. 10', 'e.g. 120.50']) {
      const colour = await page.getByPlaceholder(placeholder).evaluate((input) => getComputedStyle(input, '::placeholder').color);
      expect(colour, `${theme} ${placeholder}`).toBe(expected);
    }
    expect(await search.evaluate((input) => getComputedStyle(input, '::placeholder').color)).toBe(override);
  }
});
