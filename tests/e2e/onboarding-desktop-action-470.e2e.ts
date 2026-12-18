import { devices } from '@playwright/test';
import { expect, stubTickerLookup, test } from './support';

test.use({ ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, colorScheme: 'light' });

test('desktop setup reserves one action baseline and lets long questions scroll', async ({ page }) => {
  await stubTickerLookup(page);
  await page.goto('/onboarding?resume=1');
  const main = page.getByRole('main');
  const progress = main.getByRole('progressbar', { name: 'Question' });
  const action = main.locator('footer').getByRole('button', { name: /^(Continue|Finish)$/ });
  const skip = main.getByRole('button', { name: 'Skip', exact: true });

  // Single-choice answers advance immediately. The three multi-entry screens share a footer.
  for (let step = 1; step <= 5; step++) {
    await expect(progress).toHaveAttribute('aria-valuenow', String(step));
    await expect(action).toHaveCount(0);
    await skip.click();
  }

  const position = async () => {
    await expect(action).toHaveCount(1);
    await expect(action).toBeVisible();
    const box = (await action.boundingBox())!;
    const skipBox = (await skip.boundingBox())!;
    expect(skipBox.y + skipBox.height).toBeLessThanOrEqual(box.y);
    const content = (await main.locator('section').boundingBox())!;
    expect(content.y + content.height).toBeLessThanOrEqual(box.y + 1);
    // Measure in document coordinates even when adding another holding scrolled the window.
    return box.y + await page.evaluate(() => window.scrollY);
  };

  let baseline = 0;
  for (const [step, title] of [[6, /Which company sizes/], [7, /What will you watch/], [8, /What do you own/]] as const) {
    await expect(main.getByRole('heading', { level: 1, name: title })).toBeFocused();
    await expect(progress).toHaveAttribute('aria-valuenow', String(step));
    await expect(action).toHaveAccessibleName(step === 8 ? 'Finish' : 'Continue');
    const top = await position();
    if (step === 6) baseline = top;
    expect(top, `${title} action jumped above the shared baseline`).toBeGreaterThanOrEqual(baseline - 3);
    if (top > baseline + 3) {
      expect(await page.evaluate(() => document.documentElement.scrollHeight), `${title} grew without a scrollable page`).toBeGreaterThan(800);
    }
    await action.scrollIntoViewIfNeeded();
    await expect(action).toBeInViewport({ ratio: 1 });
    if (step < 8) await action.click();
  }

  // Force genuine growth so the long-page assertion cannot silently go unexercised.
  for (const symbol of ['AMD', 'NVDA', 'MSFT', 'AAPL']) {
    if (symbol !== 'AMD') await main.getByRole('button', { name: 'Add another' }).click();
    await main.getByRole('textbox', { name: 'Ticker or company name' }).fill(symbol);
    await main.getByRole('button', { name: 'Add', exact: true }).click();
    await main.getByRole('textbox', { name: `Shares of ${symbol}` }).fill('1');
  }
  expect(await position()).toBeGreaterThan(baseline + 3);
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeGreaterThan(800);
  await action.scrollIntoViewIfNeeded();
  await expect(action).toBeInViewport({ ratio: 1 });
  await action.click();
  await expect(main.getByRole('heading', { name: /Solo cannot message you/ })).toBeVisible();
});

test('desktop money setup keeps an invalid amount and its error above Continue', async ({ page }) => {
  await page.goto('/onboarding?beat=capital&only=1');
  const main = page.getByRole('main');
  const cash = main.getByRole('textbox', { name: 'Cash available' });
  const action = main.getByRole('button', { name: 'Continue' });
  await cash.fill('-5');
  const error = main.getByText('An amount cannot be negative.');
  await expect(error).toBeVisible();
  await expect(cash).toHaveValue('-5');
  await expect(cash).toHaveAttribute('aria-invalid', 'true');
  await expect(cash).toHaveAccessibleDescription('An amount cannot be negative.');
  await expect(action).toBeDisabled();
  const errorBox = (await error.boundingBox())!;
  const actionBox = (await action.boundingBox())!;
  expect(errorBox.y + errorBox.height).toBeLessThanOrEqual(actionBox.y);
  await cash.fill('5000');
  await expect(error).toHaveCount(0);
  await action.click();
  await expect(main.getByRole('heading', { name: /The most in one holding/ })).toBeVisible();
});
