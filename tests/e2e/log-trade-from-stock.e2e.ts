import { asReturningVisitor, expect, test } from './support';

/** "Log a trade" on a stock's page used to lead to a page with nothing filled in, and for an account no form at all. */
test('Log a trade on a stock page opens the form with that stock in it, and not in the address', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/tickers/NVDA');
  await page.getByRole('link', { name: 'Log a trade' }).click();
  const form = page.getByRole('dialog', { name: 'Log a trade' });
  await expect(form.getByPlaceholder('e.g. NVDA')).toHaveValue('NVDA');
  expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe('/trades');
  // Read once: a reload is a plain visit.
  await page.reload();
  await expect(page.getByRole('button', { name: 'Log a trade' })).toBeVisible();
  await expect(form).toHaveCount(0);
});
