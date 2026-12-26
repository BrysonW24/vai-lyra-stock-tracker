import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { phoneFit } from './fall-states';
import { reader } from './session';

/**
 * The practice ticket (practice-account-orders-v3.html, frames 4, 17 and 18) for a company that does not exist. The
 * answers are the ones the server gives (paper-try/route.test.ts), so no picture depends on the day or on a saved trade.
 */
const size = (amount: number, shares: number, over: object = {}) => ({
  amount, shares, cost: shares * 190.19 + 3, costOwn: shares * 190.19 + 3, currencyCost: 0, cashLeft: 9000, accountShare: shares ? 9 : null, mostShares: false, token: shares ? `sample-${shares}` : null, ...over,
});
const OFFER = {
  ok: true, id: 'intent_NWR_1', symbol: 'NWR', company: 'Northwind Robotics', price: 190, priceFrom: 'Yahoo Finance', currency: 'USD',
  from: { sessions: [{ market: 'US', open: false, day: '2026-12-08' }] },
  move: { text: '+0.8% on Tuesday', tone: 'up' }, reasons: [], risk: { fact: 'Its biggest fall in the past year was 23%.', from: 'Yahoo Finance daily closes' }, account: 'USD', cash: 10_000, rate: null, oneCosts: 193.19, smallest: 500,
  sizes: [size(500, 2), size(1000, 5), size(2000, 10)],
};
const aud = (amount: number, shares: number) => size(amount, shares, { cost: shares * 293.2 + 5, currencyCost: shares * 0.58 });
const IN_AUD = { ...OFFER, account: 'AUD', rate: { rate: 1.5385, day: '2026-12-08' }, sizes: [aud(500, 1), aud(1000, 3), aud(2000, 6)] };
const BOUGHT = { ok: true, order: { symbol: 'NWR', quantity: 5 }, checks: { index: 'QQQ', days: [{ days: 5, on: '2026-12-15' }, { days: 20, on: '2027-01-07' }, { days: 60, on: '2027-03-08' }] } };

const SIGNED_OUT = {
  positions: [], totalInvested: 0, marketValue: 0, unrealisedPnl: 0, unrealisedPnlPct: 0, openPositions: 0, fillCount: 0, startingEquity: 5000, equity: 5000, equityCurve: [5000],
  realisedPnl: 0, closedTrades: 0, winRate: 0, avgWin: 0, avgLoss: 0, expectancy: 0, dataSource: 'demo', currency: 'USD', signedOut: true,
};

/** `offer` null: the price never arrives. */
const answers = (offer: object | null, status = 200) => async (page: Page) => {
  await page.route('**/api/reference/stocks*', (route) => route.fulfill({ json: { stocks: [{ symbol: 'NWR', name: 'Northwind Robotics' }, { symbol: 'NWRX', name: 'Northwind Exploration and Minerals Holdings' }] } }));
  await page.route('**/api/names-scored', (route) => route.fulfill({ json: { symbols: ['NWR'] } }));
  await page.route('**/api/trading/paper-try', (route) => {
    if ((route.request().postDataJSON() as { action: string }).action === 'buy') return route.fulfill({ json: BOUGHT });
    return offer ? route.fulfill({ status, json: offer }) : undefined;
  });
};

const search = async (page: Page) => {
  await page.getByRole('button', { name: 'Propose a practice trade' }).click();
  await page.getByRole('textbox', { name: 'Which company?' }).fill('Northwind');
  await expect(page.getByRole('button', { name: /Northwind Robotics/ })).toBeVisible();
};
const fits = (page: Page) => phoneFit(page, page.locator('main').first());
const show = (says: string) => async (page: Page) => {
  await search(page);
  await page.getByRole('button', { name: /Northwind Robotics/ }).click();
  await expect(page.getByText(says).first()).toBeVisible();
  await fits(page);
};

const at = { path: '/paper-bot', user: reader('alerts-reader@example.test'), darkToo: true };
export const PRACTICE_TICKET_STATES = [
  { ...at, name: 'practice-ticket-company', before: answers(OFFER), open: async (page: Page) => { await search(page); await fits(page); } },
  { ...at, name: 'practice-ticket', before: answers(OFFER), open: show('Buys 5 shares') },
  { ...at, name: 'practice-ticket-aud', before: answers(IN_AUD), open: show('Buys 3 shares') },
  { ...at, name: 'practice-ticket-reading', before: answers(null), open: show('Reading the price and your practice cash...') },
  { ...at, name: 'practice-ticket-no-price', before: answers({ ok: false }, 502), open: show('Lyra could not read a price just now.') },
  { ...at, name: 'practice-ticket-no-score', before: answers({ ok: false, wait: true, reason: 'NWR has no score yet, so there is nothing to check it on.' }), open: show('NWR has no score yet, so there is nothing to check it on.') },
  { ...at, name: 'practice-ticket-too-dear', before: answers({ ...OFFER, price: 1400, oneCosts: 1404.4, sizes: [size(500, 0), size(1000, 0), size(2000, 1, { cost: 1404.4, costOwn: 1404.4 })] }), open: show('Use US$2,000 instead') },
  {
    ...at, name: 'practice-ticket-signed-out',
    // The account reading of someone whose sign-in has ended.
    before: (page: Page) => page.route('**/api/trading/paper-account', (route) => route.fulfill({ json: SIGNED_OUT })),
    open: async (page: Page) => {
      await page.getByRole('button', { name: 'Propose a practice trade' }).click();
      await expect(page.getByRole('button', { name: 'See an example trade' })).toBeVisible();
      await fits(page);
    },
  },
  {
    ...at, name: 'practice-ticket-bought', before: answers(OFFER),
    open: async (page: Page) => {
      await show('Buys 5 shares')(page);
      await page.getByRole('button', { name: 'Buy 5 with pretend money' }).click();
      await expect(page.getByText('5 NWR bought with pretend money')).toBeVisible();
      await fits(page);
    },
  },
];
