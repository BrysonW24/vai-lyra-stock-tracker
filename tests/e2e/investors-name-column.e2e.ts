import { asReturningVisitor, expect, test } from './support';

/**
 * Walk of live 0.545.0 (20 Dec): with a manager opened on /investors at 375 wide, the company column was 36px,
 * so names broke mid-word ("Taiwa/n/Semic..."). The weight and the tag kept their whole width beside it. The
 * row now ends on one word and one short figure. Only layout can show the column is wide enough, so it is measured.
 */
test('an opened manager keeps a real name column at 375 wide', async ({ page, problems }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await asReturningVisitor(page);
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
  await page.goto('/investors');
  await page.getByRole('region', { name: 'Managers' }).getByRole('button').first().click();

  // The name column of each row: the second part of the kit's ticker row, after the logo.
  const names = page.getByRole('dialog').locator('section[aria-label="Moves"] li > div:first-child > span:nth-child(2)');
  await expect(names.first()).toBeVisible();
  const widths = await names.evaluateAll((elements) => elements.map((element) => Math.round(element.getBoundingClientRect().width)));
  expect(widths.length).toBeGreaterThan(0);
  for (const width of widths) expect(width).toBeGreaterThanOrEqual(160);
  expect(problems).toEqual([]);
});
