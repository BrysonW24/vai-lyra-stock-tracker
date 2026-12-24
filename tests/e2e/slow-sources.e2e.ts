/**
 * Government contracts and the RBA Chart Pack with their outside sources held silent (silent-sources.cjs): on the
 * walk of 25 Dec one gave nothing in 30 seconds and the other nothing for 15 to 26. Each must open at once in its
 * own shape, give up after a short wait, and say who did not answer.
 */
import { SILENT_PORT } from '../../playwright.config';
import { asReturningVisitor, expect, expectNoCrash, test } from './support';

test.use({ baseURL: `http://localhost:${SILENT_PORT}` });
test.beforeEach(async ({ page }) => { await asReturningVisitor(page); });

/** The page is there long before the source could have answered. */
const AT_ONCE = { timeout: 6_000 };
/** The eight seconds the app waits, and room for a busy runner. */
const GIVES_UP = { timeout: 16_000 };

test('Government contracts opens at once, then says USAspending did not answer', async ({ page }) => {
  await page.goto('/awards', { waitUntil: 'commit' });
  await expect(page.getByRole('heading', { level: 1, name: 'Government contracts' })).toBeVisible(AT_ONCE);
  await expect(page.getByText('Reading USAspending')).toBeVisible();
  await expect(page.locator('[data-skeleton]').first()).toBeVisible();

  await expect(page.getByRole('alert').filter({ hasText: 'USAspending did not answer.' })).toBeVisible(GIVES_UP);
  await expect(page.locator('[data-testid="loading-part"]')).toHaveCount(0);
  await expect(page.getByText('No live awards yet')).toHaveCount(0);

  // Try again asks again, and opens at once again.
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Reading USAspending')).toBeVisible(AT_ONCE);
  await expectNoCrash(page);
});

test('the Chart Pack and a section link open at once, then say who did not answer', async ({ page }) => {
  await page.goto('/economy/chart-pack', { waitUntil: 'commit' });
  const inflation = page.getByRole('link', { name: /Australian Inflation/ });
  await expect(inflation).toBeVisible(AT_ONCE);

  await inflation.click();
  await expect(page.getByRole('heading', { level: 1, name: 'Australian Inflation' })).toBeVisible(AT_ONCE);
  await expect(page.getByText('Consumer Price Inflation', { exact: true })).toBeVisible();
  await expect(page.getByText('Reading the latest ABS and RBA figures')).toBeVisible();
  await expect(page.locator('main [data-skeleton]').first()).toBeVisible();

  await expect(page.getByText('The ABS did not answer just now.').first()).toBeVisible(GIVES_UP);
  await expect(page.locator('main [data-skeleton]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await expectNoCrash(page);
});
