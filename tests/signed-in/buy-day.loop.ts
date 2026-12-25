import type { Page } from '@playwright/test';
import { expect, expectNoCrash, test } from '../e2e/support';
import { DOLLARS, IDEA, pictures, signIn, startAgain, started } from './loop-page';

/** A signed-in reader logs shares they already bought, with the day chosen and with it left empty. The holding says the day only when they gave one. */
test.beforeEach(startAgain);

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Log a trade' });

async function typeTheBuy(page: Page) {
  await signIn(page, DOLLARS);
  await page.goto('/trades');
  const log = page.getByRole('button', { name: 'Log a trade' });
  await started(log);
  await log.click();
  await sheet(page).getByLabel('Ticker').fill(IDEA);
  await sheet(page).getByLabel('Shares').fill('5');
  await sheet(page).getByLabel('Price per share').fill('80');
}

/** The holding, opened on a fresh visit, so what it says was saved. */
async function openTheHolding(page: Page) {
  await page.goto('/holdings');
  const holding = page.getByRole('region', { name: 'Holdings' }).getByRole('listitem').filter({ hasText: IDEA });
  await expect(holding).toHaveCount(1);
  await expect(holding).toContainText('5 shares');
  const details = holding.getByRole('button', { name: `${IDEA} details` });
  await started(details);
  await details.click();
  await expect(holding.getByRole('button', { name: `Edit ${IDEA}` })).toBeVisible();
  return holding;
}

test('a buy with its day chosen: the holding says that day', async ({ page }, info) => {
  await typeTheBuy(page);
  await sheet(page).getByLabel('Day you bought').fill('2026-12-01');
  await expect(sheet(page).getByText('Your return and tax date count from this day.')).toBeVisible();
  await pictures(page, info, 'buy-day-chosen');
  await sheet(page).getByRole('button', { name: 'Log trade' }).click();
  await expect(page.getByText(`Saved to your trade log: 5 ${IDEA} you bought at US$80.00.`)).toBeVisible();

  const holding = await openTheHolding(page);
  await expect(holding.getByText('Bought 1 Dec 2026')).toBeVisible();
  await pictures(page, info, 'buy-day-chosen-holding');
  await expectNoCrash(page);
});

test('a buy with its day left empty: the holding has no day, never today', async ({ page }, info) => {
  await typeTheBuy(page);
  await expect(sheet(page).getByText("Leave it empty if you don't know.")).toBeVisible();
  await pictures(page, info, 'buy-day-empty');
  await sheet(page).getByRole('button', { name: 'Log trade' }).click();
  await expect(sheet(page).getByText('The day you bought is not known.')).toBeVisible();
  const addTheDay = sheet(page).getByRole('link', { name: 'Add the day' });
  await expect(addTheDay).toHaveAttribute('href', '/holdings');
  await pictures(page, info, 'buy-day-empty-saved');
  // The link opens this holding with its day to fill in, and no address names the share.
  await addTheDay.click();
  await expect(page.getByRole('heading', { name: `Edit ${IDEA}` })).toBeVisible();
  await expect(page.getByLabel('Purchase date')).toHaveValue('');
  await expect(page).toHaveURL(/\/holdings$/);

  const holding = await openTheHolding(page);
  await expect(holding.getByText(/^Bought /)).toHaveCount(0);
  await pictures(page, info, 'buy-day-empty-holding');
  await expectNoCrash(page);
});
