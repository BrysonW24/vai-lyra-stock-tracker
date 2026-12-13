import { devices } from '@playwright/test';
import { expect, test } from './support';

test.use({ ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, colorScheme: 'light' });

test('desktop setup reserves one action baseline and lets long questions scroll', async ({ page }) => {
  await page.goto('/onboarding?resume=1');
  const main = page.getByRole('main');
  const action = main.locator('[data-setup-primary]:visible');
  const skip = main.getByRole('button', { name: 'Skip for now', exact: true });

  const position = async () => {
    await expect(action).toHaveCount(1);
    await page.waitForTimeout(500); // outgoing SceneSlider content has left the page
    return (await action.boundingBox())!;
  };

  const first = await position();
  const baseline = first.y;
  for (const heading of [/market universe/i, /Add your watchlist/i, /Add your holdings/i, /trading strategy/i, /Your money \(optional\)/i]) {
    await skip.click();
    await expect(main.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    const box = await position();
    expect(box.y, `${heading} action jumped above the shared baseline`).toBeGreaterThanOrEqual(baseline - 3);
    if (box.y > baseline + 3) {
      const scrollHeight = await page.evaluate(() => document.documentElement.scrollHeight);
      expect(scrollHeight, `${heading} grew without a scrollable page`).toBeGreaterThan(800);
    }
    const skipBox = (await skip.boundingBox())!;
    expect(box.y + box.height).toBeLessThanOrEqual(skipBox.y + 1);
  }

  await main.getByRole('textbox', { name: 'Cash available' }).fill('-5');
  const error = main.getByText('An amount cannot be negative.');
  await expect(error).toBeVisible();
  const errorBox = (await error.boundingBox())!;
  const actionBox = (await position());
  expect(errorBox.y + errorBox.height).toBeLessThanOrEqual(actionBox.y);
});
