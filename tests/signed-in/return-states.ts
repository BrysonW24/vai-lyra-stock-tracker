import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { closes, DAY, GENTLE, iso, phoneFit } from './fall-states';
import { reader } from './session';

/**
 * The one return on Portfolio, held and sold shares together, under How your book is split. The reader holds ten names
 * in US dollars; their sales, the index, the rates and the dividends are answered here with made-up figures.
 */
const BOUGHT = '2026-02-03';
const along = (share: number) => iso(Date.parse(BOUGHT) + share * (Date.now() - Date.parse(BOUGHT)));
const sold = (symbol: string, currency: string, shares: number, cost: number, worth: number, share: number) => ({
  symbol, currency, shares, sharesToday: shares, boughtOn: BOUGHT, cost, soldOn: along(share), worth, tradeNumber: `commsec:${symbol}`,
  tax: { twelveMonthsOn: '2027-02-03', heldOverTwelveMonths: false, taxYear: '2025-26' },
});
const ORCL = sold('ORCL', 'USD', 10, 2_150.5, 2_624, 0.8);
const SHOP = sold('SHOP', 'USD', 20, 2_480, 1_906.25, 0.4);
const CBA = sold('CBA.AX', 'AUD', 12, 1_812, 2_045.6, 0.6);
/** A sale whose purchase the broker's file did not have. */
const UNKNOWN = { symbol: 'CSL.AX', currency: 'AUD', soldOn: along(0.5), shares: 6, worth: 1_590, reason: 'record', tradeNumber: 'commsec:9' };

export const answers = (sales: { status: number; json: unknown }) => async (page: Page) => {
  const index = closes(GENTLE, 600, 0.5, 1825);
  const rate = closes(GENTLE, 1.55, 0.2, 1825);
  await page.route('**/api/portfolio/frame', (route) => route.fulfill({ json: {
    audPerUsd: rate.closes.at(-1), rateSession: iso(Date.now() - DAY), indices: { USD: index, AUD: index }, funds: { USD: index, AUD: index },
    rates: { dates: rate.dates, audPerUsd: rate.closes, source: 'European Central Bank', readOn: iso(Date.now()) },
  } }));
  await page.route('**/api/holdings/actions', async (route) => {
    const { symbols } = route.request().postDataJSON() as { symbols: string[] };
    await route.fulfill({ json: { actions: Object.fromEntries(symbols.map((symbol) => [symbol, {
      currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', splits: [], closes: {}, readAt: new Date().toISOString(), dividends: symbol === 'KO' ? [{ exDate: along(0.3), amount: 0.51 }] : [],
    }])) } });
  });
  await page.route('**/api/portfolio/sold', (route) => route.fulfill(sales));
};
export const saved = (parcels: unknown[], leftOut: unknown[] = []) => answers({ status: 200, json: { ok: true, sold: { parcels, leftOut, kept: {} } } });

const show = (state: 'figure' | 'none', ...says: Array<string | RegExp>) => async (page: Page) => {
  const row = page.locator('summary').filter({ hasText: 'How your book is split' });
  await expect(row).toBeVisible({ timeout: 45_000 });
  await row.click();
  const card = page.locator(`[data-held-and-sold="${state}"]`);
  await expect(card).toBeVisible({ timeout: 45_000 });
  for (const words of says) await expect(card).toContainText(words);
  await phoneFit(page, card);
  // No figure or word runs past the card.
  expect.soft(await card.evaluate((box) => [...box.querySelectorAll('span')].filter((part) => part.getBoundingClientRect().right > box.getBoundingClientRect().right + 1).map((part) => part.textContent))).toEqual([]);
  await card.evaluate((box) => box.scrollIntoView({ block: 'center', behavior: 'instant' }));
};

const at = { path: '/portfolio', user: reader('charts-reader@example.test') };
export const RETURN_STATES = [
  { ...at, name: 'return-held-and-sold', darkToo: true, before: saved([SHOP, ORCL]), open: show('figure', 'Return, held and sold', 'on shares you sold', 'Index figures: Yahoo Finance') },
  { ...at, name: 'return-sale-left-out', before: saved([SHOP, CBA, ORCL], [UNKNOWN]), open: show('figure', '1 sale left out: CSL.AX', 'European Central Bank') },
  { ...at, name: 'return-sales-not-read', before: answers({ status: 503, json: { ok: false } }), open: show('none', 'Your saved sales could not be read') },
];
