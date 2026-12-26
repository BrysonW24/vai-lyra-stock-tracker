import { devices } from '@playwright/test';
import { expect, started, stubTickerLookup, test } from './support';

test.use({ ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, colorScheme: 'light' });

test('desktop setup has the words and buttons on the left and the picture on the right', async ({ page }) => {
  await stubTickerLookup(page);
  await page.goto('/onboarding?resume=1');
  const main = page.getByRole('main');
  const button = (name: string) => main.getByRole('button', { name, exact: true });
  /** The picture starts right of everything the reader presses, level with the title, and the page never scrolls sideways. */
  const twoColumns = async (picture: string, title: RegExp, action: string) => {
    const right = (await main.getByRole('region', { name: picture }).boundingBox())!;
    const heading = (await main.getByRole('heading', { level: 1, name: title }).boundingBox())!;
    const press = (await button(action).boundingBox())!;
    expect(heading.x + heading.width, `${title} beside ${picture}`).toBeLessThanOrEqual(right.x);
    expect(press.x + press.width, `${action} beside ${picture}`).toBeLessThanOrEqual(right.x);
    expect(press.y).toBeGreaterThan(heading.y);
    expect(Math.abs(right.y - heading.y)).toBeLessThan(60);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await expect(button(action)).toBeInViewport({ ratio: 1 });
  };

  await expect(main.getByRole('heading', { level: 1, name: /What do you own/ })).toBeVisible();
  await twoColumns('What you get', /What do you own/, 'Load your CommSec file');
  await started(button('Type a holding'));
  await button('Type a holding').click();
  for (const symbol of ['AMD', 'NVDA', 'MSFT', 'AAPL']) {
    if (symbol !== 'AMD') await button('Add another').click();
    await main.getByRole('textbox', { name: 'Ticker or company name' }).fill(symbol);
    await button('Add').click();
    await main.getByRole('textbox', { name: `Shares of ${symbol}` }).fill('1');
  }
  // Four typed holdings make a long picture. The button stays at the top beside it.
  await button('These are mine').scrollIntoViewIfNeeded();
  await button('These are mine').click();
  await expect(main.getByRole('heading', { level: 1, name: /Your 4 holdings are in/ })).toBeFocused();
  await button('Open Home').scrollIntoViewIfNeeded();
  await expect(button('Open Home')).toBeInViewport({ ratio: 1 });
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
