import type { Locator } from '@playwright/test';
import { asReturningVisitor, expect, started, test } from './support';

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
  const button = (name: string) => main.getByRole('button', { name, exact: true });
  const caveat = main.getByText(/sample scores written by hand/i);
  const progress = main.getByRole('progressbar', { name: 'Setup' });
  await expect(progress).toHaveAttribute('aria-valuemax', '2');
  await expect(main.getByRole('heading', { name: /What do you own/ })).toBeVisible();
  await checkTargets(main.getByRole('button', { name: /^(Load your CommSec file|Type a holding|I own nothing yet)/ }), 3);
  await expect(caveat).toHaveCount(0);
  await started(button('Type a holding'));
  await button('Type a holding').click();
  await checkTargets(main.getByRole('textbox').or(button('Add')), 2);
  await expect(caveat).toHaveCount(0);
  await button('Skip').click();
  await expect(main.getByRole('heading', { name: /You are set up/ })).toBeVisible();
  await expect(progress).toHaveAttribute('aria-valuenow', '2');
  await expect(main.getByRole('switch').or(main.getByRole('radio')).or(main.getByRole('checkbox'))).toHaveCount(0);
  await expect(main.getByText('Alerts need an account.')).toBeVisible();
  await checkTargets(main.getByRole('button'), 3);
  await button('Open Home').click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  await expect(main.getByRole('heading', { name: /Review your notification options/ })).toHaveCount(0);
  await expect(main.getByText(/how you want to be alerted|receive setup alerts/i)).toHaveCount(0);
  await expect(caveat).toHaveCount(0);

  // The detailed pilot explanation lives on the separate market-universe answer.
  await page.goto('/onboarding?beat=markets&only=1');
  await expect(main.getByRole('heading', { name: /market universe/i }).first()).toBeVisible();
  await expect(caveat).toHaveCount(1);
  await expect(main.getByText(/Lyra is in pilot/i)).toHaveCount(1);

  await page.goto('/onboarding?beat=strategy&only=1');
  const choices = main.locator('button[aria-pressed]:visible');
  // Setup no longer asks how long they hold, so it is asked here first.
  await expect(main.getByRole('heading', { name: /How long do you hold/ })).toBeVisible();
  await checkTargets(choices, 3);
  await main.getByRole('button', { name: /^Years/ }).click();
  await expect(main.getByRole('heading', { name: /How much volatility/ })).toBeVisible();
  await checkTargets(choices, 3);
  await expect(caveat).toHaveCount(0);
  await main.getByRole('button', { name: 'Some', exact: true }).click();
  await main.getByRole('button', { name: 'See all seven' }).click();
  await checkTargets(choices, 7);
  // A tap in All seven uses that set and goes home.
  await main.getByRole('button', { name: /^Oversold Bounce/ }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);

  await page.goto('/onboarding?beat=capital&only=1');
  const money = main.getByRole('progressbar', { name: 'Your money' });
  await expect(money).toHaveAttribute('aria-valuenow', '1');
  await checkTargets(main.getByRole('textbox'), 2);
  await checkTargets(main.getByRole('group', { name: 'Account currency' }).getByRole('button'), 3);
  await main.getByRole('button', { name: 'Continue' }).click();
  await expect(money).toHaveAttribute('aria-valuenow', '2');
  await checkTargets(main.getByRole('button', { name: /^\d+%$/ }), 4);
  // The input is visually hidden. Its full label is the pointer target.
  await checkTargets(main.locator('label:has(input[type="radio"])'), 6);
  const simulations = main.getByRole('switch', { name: 'Enable portfolio simulations' });
  if (await simulations.getAttribute('aria-checked') === 'false') await simulations.click();
  await checkTargets(main.getByRole('textbox', { name: 'Default trade amount' }), 1);
  await expect(caveat).toHaveCount(0);
  await main.getByRole('button', { name: 'Done' }).click();
  await expect(page).toHaveURL(/localhost:\d+\/$/);
});

test('Home has the setup row in place under the tour, and its controls are full size', async ({ page }) => {
  await asReturningVisitor(page);
  await page.context().addCookies([{ name: 'lyra_view', value: 'full', domain: 'localhost', path: '/' }]);
  await page.goto('/');
  const tour = page.getByRole('dialog', { name: 'Quick tour, 1 of 3' });
  const row = page.locator('summary').filter({ hasText: 'Finish setting up' });
  await expect(tour).toBeVisible();
  const under = await row.boundingBox();
  await page.keyboard.press('Escape');
  await expect(tour).toHaveCount(0);
  await expect(row).toBeVisible();
  expect(await row.boundingBox(), 'closing the tour moves nothing').toEqual(under);
  // Nothing is added on this device, so the row is already open on its steps.
  await expect(row.locator('xpath=..')).toHaveAttribute('open', '');
  await checkTargets(row.locator('xpath=..').locator('a:visible, button:visible'), 4);
});
