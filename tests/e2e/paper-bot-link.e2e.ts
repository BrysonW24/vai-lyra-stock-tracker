import { asReturningVisitor, expect, test } from './support';

test('a link that names a company opens the Paper Bot draft on it, and places nothing', async ({ page }) => {
  await asReturningVisitor(page);
  const sent: string[] = [];
  page.on('request', (request) => {
    if (request.method() !== 'GET' && request.url().includes('/api/trading/')) sent.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });

  await page.goto('/paper-bot?symbol=AMD&quantity=15');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Practice trade' })).toBeVisible();
  await expect(main.getByRole('textbox', { name: 'Ticker' })).toHaveValue('AMD');
  await expect(main.getByRole('textbox', { name: 'Shares' })).toHaveValue('15');
  expect(sent).toEqual([]);
});

test('an address that names no real ticker shape opens the Paper Bot as it always has', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/paper-bot?symbol=%3Cscript%3E&quantity=15');
  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Practice account' })).toBeVisible();
  await expect(main.getByRole('textbox', { name: 'Ticker' })).toHaveCount(0);
});
