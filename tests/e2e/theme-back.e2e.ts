import { asReturningVisitor, expect, test } from './support';

test.use({ viewport: { width: 375, height: 812 } });

/** Opening a company in a theme, following a link and pressing Back closed it again (Lyra-walk, 25 Dec 2026). */
test('Back to a theme has the company still open', async ({ page, problems }) => {
  await asReturningVisitor(page);
  await page.goto('/themes/agi-infrastructure');
  const company = page.getByRole('region', { name: 'Top companies' }).getByRole('button').first();
  // The row answers only once the page is live.
  await expect(async () => {
    await company.click();
    await expect(company).toHaveAttribute('aria-expanded', 'true', { timeout: 500 });
  }).toPass();
  await page.getByRole('main').getByRole('link', { name: 'See who supplies whom' }).click();
  await expect(page).toHaveURL(/\/supply-chain/);
  await page.goBack();
  await expect(page).toHaveURL(/\/themes\/agi-infrastructure$/);
  await expect(company).toHaveAttribute('aria-expanded', 'true');
  expect(problems).toEqual([]);
});
