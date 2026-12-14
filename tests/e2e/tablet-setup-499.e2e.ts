import type { Locator } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

test.use({ viewport: { width: 768, height: 1024 }, colorScheme: 'light' });

async function checkTargets(controls: Locator, minimumCount: number) {
  await expect.poll(() => controls.count()).toBeGreaterThanOrEqual(minimumCount);
  for (const control of await controls.all()) {
    await expect(control).toBeVisible();
    expect((await control.boundingBox())!.height, await control.innerText()).toBeGreaterThanOrEqual(44);
  }
}

test('Solo tablet setup fits answers and explains coverage once', async ({ page }) => {
  await page.goto('/onboarding?resume=1');
  const main = page.getByRole('main');
  const skip = main.getByRole('button', { name: 'Skip for now', exact: true }).first();
  const caveat = main.getByText(/sample scores written by hand/i);
  await main.getByRole('button', { name: 'Yes, I have traded before' }).click();
  await checkTargets(main.locator('button[aria-pressed]:visible'), 20);
  await expect(caveat).toHaveCount(0);
  await skip.click();
  await expect(main.getByRole('heading', { name: /market universe/i }).first()).toBeVisible();
  await expect(caveat).toHaveCount(1);
  await expect(main.getByText(/Lyra is in pilot/i)).toHaveCount(1);
  for (const title of [/Add your watchlist/, /Add your holdings/, /Choose your trading strategy/]) {
    await skip.click();
    await expect(main.getByRole('heading', { name: title }).first()).toBeVisible();
    await expect(caveat).toHaveCount(0);
  }
  await checkTargets(main.locator('button[aria-pressed]:visible'), 10);
  await skip.click();
  await expect(main.getByRole('heading', { name: /Your money \(optional\)/i }).first()).toBeVisible();
  const simulations = main.getByRole('switch', { name: 'Enable portfolio simulations' });
  if (await simulations.getAttribute('aria-checked') === 'false') await simulations.click();
  await expect(main.getByRole('textbox', { name: 'Default trade amount' })).toBeVisible();
  await checkTargets(main.locator('input:visible, select:visible').or(main.getByRole('button', { name: /^\d+%$/ })), 9);
  await expect(caveat).toHaveCount(0);
  await expect(page.getByText('Setup · 6/6').first()).toBeVisible();
  await skip.click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(main.getByRole('heading', { name: /Review your notification options/ })).toHaveCount(0);
  await expect(main.getByText(/how you want to be alerted|receive setup alerts/i)).toHaveCount(0);
  await expect(caveat).toHaveCount(0);
});

test('Home holds the setup row until the tour closes, then its controls are full size', async ({ page }) => {
  await asReturningVisitor(page);
  await page.context().addCookies([{ name: 'lyra_view', value: 'full', domain: 'localhost', path: '/' }]);
  await page.goto('/');
  const tour = page.getByRole('dialog', { name: 'Welcome to Lyra' });
  const row = page.locator('summary').filter({ hasText: 'Finish setting up' });
  await expect(tour).toBeVisible();
  await expect(row).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(tour).toHaveCount(0);
  await expect(row).toBeVisible();
  await row.click();
  await checkTargets(row.locator('xpath=..').locator('a:visible, button:visible'), 4);
});
