import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * Run in both engines: profile-name.e2e.ts in Chrome's, safari.e2e.ts in Safari's.
 * Profile shows a 13-letter name whole on a phone. It was cut to "Sampl..." at 320 and "Sample Re..." at 375. A name too
 * long for the row is still cut, and typing one never moves the boxes under it.
 */
async function nameIsWhole(page: Page, width: number) {
  await page.setViewportSize({ width, height: 812 });
  await asReturningVisitor(page);
  await page.goto('/account/profile');
  const name = page.getByLabel('Name', { exact: true });
  await name.fill('Sample Reader');
  const shown = page.getByTestId('profile-shown').getByText('Sample Reader', { exact: true });
  await expect(shown).toBeVisible();
  expect(await shown.evaluate((line) => line.scrollWidth - line.clientWidth), 'the whole name shows').toBeLessThanOrEqual(0);

  const change = (await page.getByText('Change icon', { exact: true }).boundingBox())!;
  expect(change.height, 'Change icon is a full press area').toBeGreaterThanOrEqual(43.5);
  expect(change.x + change.width, 'nothing runs off the side').toBeLessThanOrEqual(width);

  const before = (await name.boundingBox())!.y;
  await name.fill('A name of sixty letters, which is the most this box will take');
  expect((await name.boundingBox())!.y, 'typing a long name moves nothing').toBe(before);
}

export function profileNameWhole() {
  for (const width of [320, 375, 430]) {
    test(`Profile shows a 13-letter name whole at ${width}`, async ({ page }) => nameIsWhole(page, width));
  }
}
