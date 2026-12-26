import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { DAY, iso, phoneFit } from './fall-states';
import { answers, saved } from './return-states';
import { reader } from './session';

/**
 * What you would keep after tax. The reader holds ten names in US dollars; their sales and the exchange rates are
 * answered here with made-up figures. The tax rate is typed on the page, as a reader types it.
 */
const THIS_YEAR = iso(Date.now() - 5 * DAY);
const sold = (symbol: string, boughtOn: string, cost: number, worth: number) => ({
  symbol, currency: 'AUD', shares: 10, sharesToday: 10, boughtOn, cost, soldOn: THIS_YEAR, worth, tradeNumber: `commsec:${symbol}`,
  tax: { twelveMonthsOn: boughtOn, heldOverTwelveMonths: false, taxYear: '' },
});
const SALES = [sold('WES.AX', '2024-02-01', 3_000, 4_800), sold('CSL.AX', iso(Date.now() - 60 * DAY), 2_000, 1_600)];

const screen = (page: Page) => page.locator('[data-after-tax]');
const fits = async (page: Page, ...says: Array<string | RegExp>) => {
  for (const words of says) await expect(screen(page)).toContainText(words, { timeout: 45_000 });
  await phoneFit(page, screen(page));
};
const work = async (page: Page, rate: string, losses = '') => {
  await screen(page).getByRole('textbox', { name: 'Your tax rate' }).fill(rate, { timeout: 45_000 });
  if (losses) await screen(page).getByRole('textbox', { name: 'Losses from earlier years in A$, if any' }).fill(losses);
  await screen(page).getByRole('button', { name: 'Work it out' }).click();
};
const answered = (then?: string, ...says: Array<string | RegExp>) => async (page: Page) => {
  await work(page, '32');
  await expect(screen(page).locator('[data-after-tax-answer]')).toBeVisible();
  if (then) await screen(page).getByRole('button', { name: then }).click();
  await fits(page, ...says);
  // The typed rate is never in the address.
  expect(new URL(page.url()).search).toBe('');
};

const at = { path: '/portfolio/after-tax', user: reader('charts-reader@example.test'), before: saved(SALES) };
export const AFTER_TAX_STATES = [
  { ...at, name: 'after-tax-no-rate', open: (page: Page) => fits(page, 'Worth today', 'Type your tax rate to see how much you would keep.') },
  { ...at, name: 'after-tax-answer', darkToo: true, open: answered(undefined, 'Sold today, you keep about', 'An estimate, not tax advice', 'European Central Bank') },
  { ...at, name: 'after-tax-worked-out', darkToo: true, open: answered('How the tax is worked out', 'With all', 'Tax at 32%') },
  { ...at, name: 'after-tax-leaves-out', open: async (page: Page) => {
    await answered('What this leaves out', 'You and your income')(page);
    await screen(page).getByRole('button', { name: 'The shares and the sums' }).click();
    await fits(page, 'the tax office may not allow that loss');
  } },
  { ...at, name: 'after-tax-rules', open: answered('The rules', 'Capital gains tax reform') },
  { ...at, name: 'after-tax-not-a-rate', open: async (page: Page) => {
    await work(page, '320', 'some');
    await fits(page, 'Type a number from 0 to 100.', 'Type an amount, A$0 or more.');
  } },
  { ...at, name: 'after-tax-large-figures', before: saved([sold('WES.AX', '2024-02-01', 3_000_000, 14_800_000)]), open: async (page: Page) => {
    await work(page, '47', '1,234,567.89');
    await fits(page, 'Losses from earlier years', 'A$1,234,568');
  } },
  { ...at, name: 'after-tax-sales-not-read', before: answers({ status: 503, json: { ok: false } }), open: answered(undefined, 'Your saved sales could not be read') },
];
