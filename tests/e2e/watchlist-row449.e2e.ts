import { asReturningVisitor, expect, test } from './support';

test.use({ viewport: { width: 375, height: 812 } });

test('Solo saved rule shows dated price context and opens its level for editing', async ({ page }) => {
  // The saved close below is Fri 11 Dec. Only that week is it "on Friday"; later it is given by its date.
  await page.clock.setFixedTime(new Date('2026-12-13T00:00:00Z'));
  await asReturningVisitor(page);
  await page.addInitScript(() => {
    window.localStorage.setItem('lyra.watchlist.items', JSON.stringify([{ symbol: 'BHP.AX', targetBuyPrice: 50, targetSignalScore: 70 }]));
  });
  await page.route('**/api/ticker-lookup', (route) => route.fulfill({ json: {
    valid: true, symbol: 'BHP.AX', name: 'BHP Group', price: 56.1, currency: 'AUD',
    changePercent: 1.5, asOf: '2026-12-11T05:00:00Z', source: 'ASX',
  } }));
  await page.goto('/watchlist');
  // One list: the row carries the price context, the name link and the edit button.
  const row = page.locator('[data-watch-list] > li', { hasText: 'BHP.AX' });
  await expect(row).toContainText('A$56.10');
  await expect(row).toContainText('+1.5% on Friday');
  await expect(row).toContainText('as of');
  await expect(row.getByRole('link', { name: /BHP\.AX/ })).toHaveAttribute('href', '/tickers/BHP.AX');
  await row.getByRole('button', { name: 'BHP.AX details', exact: true }).click();
  // One main button on the opened name; Edit level and Remove are one tap down, in More.
  await expect(row.getByRole('link', { name: 'Open BHP.AX' })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Edit watch rule for BHP.AX' })).toBeHidden();
  await row.locator('[data-row-more] summary').click();
  await row.getByRole('button', { name: 'Edit watch rule for BHP.AX' }).click();
  const level = page.locator('#watch-rule input[name="targetPrice"]');
  await expect(level).toHaveValue('50');
  await expect(level).toBeFocused();
});
