import type { Page } from '@playwright/test';
import type { Account } from '../../src/components/paper-bot/paper-bot-types';
import { expect } from '../e2e/support';
import { phoneFit } from './fall-states';
import { reader } from './session';

/** The practice account (practice-account-orders-v3.html, frames 1 and 21) on made-up figures. Waiting orders and shorts are not built yet. */
const EMPTY: Account = {
  positions: [], totalInvested: 0, marketValue: 0, unrealisedPnl: 0, unrealisedPnlPct: 0, openPositions: 0, fillCount: 0, startingEquity: 5000, equity: 5000, equityCurve: [5000],
  realisedPnl: 0, closedTrades: 0, wins: 0, losses: 0, winRate: 0, avgWin: 0, avgLoss: 0, expectancy: 0, dataSource: 'persisted', currency: 'USD',
};
const HELD: Account = {
  ...EMPTY, totalInvested: 1390, marketValue: 1425, unrealisedPnl: 32, unrealisedPnlPct: 2.3, openPositions: 2, fillCount: 2, equity: 5032, equityCurve: [5000, 4998, 5032],
  positions: [
    { symbol: 'NVDA', quantity: 6, avgEntryPrice: 150, currentPrice: 157.5, marketValue: 945, unrealisedPnl: 44, unrealisedPnlPct: 4.9, currency: 'USD' },
    { symbol: 'NFLX', quantity: 5, avgEntryPrice: 98, currentPrice: 96, marketValue: 480, unrealisedPnl: -12, unrealisedPnlPct: -2.4, currency: 'USD' },
  ],
  priceSessions: [{ market: 'US', open: false, day: '2026-12-08' }],
};

const state = (name: string, account: Account, ready: string) => ({
  name, path: '/paper-bot', user: reader('missed-reader@example.test'), darkToo: true,
  before: async (page: Page) => {
    await page.route('**/api/trading/paper-account', (route) => route.fulfill({ json: account }));
    await page.route('**/api/trading/notifications', (route) => route.fulfill({ json: { flags: [], channels: [] } }));
  },
  open: async (page: Page) => {
    await expect(page.getByText(ready, { exact: true })).toBeVisible();
    await phoneFit(page, page.locator('main').first());
  },
});

export const PRACTICE_ACCOUNT_STATES = [
  state('practice-account', HELD, 'Where it sits'),
  state('practice-account-new', EMPTY, 'Nothing bought yet'),
];
