import { asReturningVisitor, expect, test } from './support';

/**
 * Walk of live 0.545.0 (20 Dec): with a manager opened on /investors at 375 wide, the company column was 36px,
 * so names broke mid-word ("Taiwa/n/Semic..."). The weight and the tag kept their whole width beside it. On a
 * phone the name now keeps a 10rem column and they wrap under it. Only layout can show that, so it is measured.
 */
test('an opened manager keeps a real name column at 375 wide', async ({ page, problems }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await asReturningVisitor(page);
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
  await page.goto('/investors');
  await page.getByRole('button', { name: /positions? listed/ }).first().click();

  const names = page.getByRole('dialog').getByTestId('move-name');
  await expect(names.first()).toBeVisible();
  const widths = await names.evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().width)));
  expect(widths.length).toBeGreaterThan(0);
  for (const width of widths) expect(width).toBeGreaterThanOrEqual(160);
  expect(problems).toEqual([]);
});
