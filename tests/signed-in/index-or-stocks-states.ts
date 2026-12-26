import type { Page } from '@playwright/test';
import type { LocalHolding } from '../../src/lib/local-portfolio';
import type { LocalTradeLog } from '../../src/lib/local-trades';
import { asReturningVisitor, expect } from '../e2e/support';
import { closes, DAY, GENTLE, iso, phoneFit } from './fall-states';

/**
 * "Index fund or stocks" (index-fund-or-stocks-b-v3.html), each state in both colours at every width. The book is a
 * visitor's own, kept on the device, so one page can hold two markets, a sale, index funds, and names with no price or
 * no purchase day. Real tickers, made-up figures: every price, rate and dividend the page asks for is answered here.
 */
interface Name {
  symbol: string;
  shares: number;
  /** For one share: what it cost, and its last close. */
  cost: number;
  now: number;
  /** Days ago. */
  bought: number;
  /** Days ago, for one that is all sold. */
  sold?: number;
  noDay?: true;
  noPrice?: true;
  /** What the price source says it is. `lost`: it was not read. */
  is?: 'fund' | 'unknown' | 'lost';
}

const ago = (days: number) => iso(Date.now() - days * DAY);
const currencyFor = (symbol: string) => (symbol.endsWith('.AX') ? 'AUD' : 'USD');

/** Weekday closes from the cost on the day it was bought to the last close, with a rise and fall between them. */
function priced({ cost, now, bought }: Name) {
  const dates: string[] = [];
  const prices: number[] = [];
  for (let back = 1825; back >= 1; back--) {
    const day = ago(back);
    if ([0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay())) continue;
    const along = Math.min(1, Math.max(0, (bought - back) / Math.max(1, bought - 1)));
    dates.push(day);
    prices.push(Number((cost + (now - cost) * along + cost * 0.12 * Math.sin(along * 17) * Math.sin(along * Math.PI)).toFixed(2)));
  }
  return { dates, closes: prices, lastDayFinished: true };
}
const LAST = priced({ symbol: '', shares: 0, cost: 1, now: 1, bought: 1 }).dates.at(-1)!;
const closeOn = (name: Name, day: string) => {
  const { dates, closes: prices } = priced(name);
  return prices[dates.filter((date) => date <= day).length - 1]!;
};

const holding = ({ symbol, shares, cost, bought, noDay }: Name): LocalHolding =>
  ({ symbol, quantity: shares, averageBuyPrice: cost, ...(noDay ? {} : { purchaseDate: bought === 0 ? LAST : ago(bought) }) });
/** The purchase and the sale of one that is all sold, as this device's trade log keeps them. */
function trades(name: Name): LocalTradeLog[] {
  if (!name.sold) return [];
  const { symbol, shares, cost, bought, sold } = name;
  const price = closeOn(name, ago(sold));
  const trade = { symbol, currency: currencyFor(symbol), status: 'applied' as const, source: null, undone_at: null };
  return [
    { ...trade, id: `${symbol}-buy`, side: 'buy', quantity_delta: shares, fill_price: cost, notional_value: shares * cost, cash_delta: -shares * cost, traded_on: ago(bought), created_at: `${ago(bought)}T03:00:00Z`, holding_before: null, holding_after: holding(name) },
    { ...trade, id: `${symbol}-sell`, side: 'sell', quantity_delta: -shares, fill_price: price, notional_value: shares * price, cash_delta: shares * price, traded_on: ago(sold), created_at: `${ago(sold)}T03:00:00Z`, holding_before: holding(name), holding_after: null },
  ];
}

interface Scene {
  /** The fund's prices could not be read. */
  unread?: true;
  /** The index was read and the funds were not, and one name has no daily closes: no dividends, and no line. */
  priceOnly?: true;
}

const book = (names: Name[], { unread, priceOnly }: Scene = {}) => async (page: Page) => {
  // A visitor: the picture's own sign-in goes first, since an account is never shown a device's holdings.
  await page.context().clearCookies();
  await asReturningVisitor(page);
  await page.context().addCookies([{ name: 'lyra_demo', value: '1', domain: 'localhost', path: '/' }]);
  await page.addInitScript(([held, logs]) => {
    window.localStorage.setItem('lyra.portfolio.holdings', held!);
    window.localStorage.setItem('lyra.trades.logs', logs!);
  }, [JSON.stringify(names.filter(({ sold }) => !sold).map(holding)), JSON.stringify(names.flatMap(trades))]);

  const known = (symbol: string) => names.find((name) => name.symbol === symbol);
  const fund = { USD: closes(GENTLE, 600, 0.5, 1825), AUD: closes(GENTLE, 88, 0.35, 1825) };
  const rate = closes(GENTLE, 1.55, 0.2, 1825);
  await page.route('**/api/portfolio/frame', (route) => (unread ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: {
    audPerUsd: rate.closes.at(-1), rateSession: rate.dates.at(-1), indices: fund, ...(priceOnly ? {} : { funds: fund }),
    rates: { dates: rate.dates, audPerUsd: rate.closes, source: 'European Central Bank', readOn: ago(0) },
  } })));
  await page.route('**/api/ticker-lookup*', (route) => {
    const { symbol } = route.request().postDataJSON() as { symbol: string };
    const name = known(symbol);
    if (!name || name.noPrice) return route.fulfill({ json: { valid: false, symbol, price: null } });
    return route.fulfill({ json: { valid: true, symbol, name: symbol, price: closeOn(name, LAST), currency: currencyFor(symbol), exchange: 'TEST', changePercent: 0.4, asOf: `${LAST}T20:00:00Z`, sessionDate: LAST, source: 'Yahoo Finance' } });
  });
  await page.route('**/api/holdings/actions', (route) => {
    const { symbols } = route.request().postDataJSON() as { symbols: string[] };
    return route.fulfill({ json: { actions: Object.fromEntries(symbols.map((symbol) => {
      const is = known(symbol)?.is;
      const kind = is === 'unknown' ? {} : { kind: is ?? (/^(SPY|STW\.AX)$/.test(symbol) ? 'fund' : 'company') };
      return [symbol, is === 'lost' ? null : { currency: currencyFor(symbol), splits: [], closes: {}, readAt: new Date().toISOString(), dividends: symbol === 'TXN' ? [{ exDate: ago(60), amount: 1.36 }] : [], ...kind }];
    })) } });
  });
  await page.route('**/api/holdings/closes', (route) => {
    const { symbols } = route.request().postDataJSON() as { symbols: string[] };
    const read = symbols.flatMap((symbol, place) => {
      const name = known(symbol);
      return name && !name.noPrice && !(priceOnly && place === 0) ? [[symbol, priced(name)] as const] : [];
    });
    return route.fulfill({ json: { closes: Object.fromEntries(read) } });
  });
};

const whole = (page: Page) => page.locator('[data-index-or-stocks-page]');
const show = (kind: string, ...says: Array<string | RegExp>) => async (page: Page) => {
  await expect(page.locator(`[data-index-or-stocks-page="${kind}"]`)).toBeVisible({ timeout: 45_000 });
  for (const words of says) await expect(whole(page)).toContainText(words);
  await phoneFit(page, whole(page));
};

const UBER: Name = { symbol: 'UBER', shares: 40, cost: 62, now: 91.4, bought: 640 };
const SHOP: Name = { symbol: 'SHOP', shares: 18, cost: 118, now: 104.2, bought: 420 };
const TXN: Name = { symbol: 'TXN', shares: 9, cost: 171, now: 196.5, bought: 300 };
const BHP: Name = { symbol: 'BHP.AX', shares: 50, cost: 41.2, now: 39.1, bought: 500 };
const SNAP: Name = { symbol: 'SNAP', shares: 90, cost: 12.4, now: 8.1, bought: 560, sold: 210 };
const SPY: Name = { symbol: 'SPY', shares: 9, cost: 498, now: 552, bought: 450 };
const STW: Name = { symbol: 'STW.AX', shares: 60, cost: 71, now: 81, bought: 380 };
const GLD: Name = { symbol: 'GLD', shares: 4, cost: 210, now: 246, bought: 330, is: 'fund' };
const ZZZT: Name = { symbol: 'ZZZT', shares: 30, cost: 6, now: 7.2, bought: 250, is: 'unknown' };
const NO_DAY: Name = { symbol: 'CSCO', shares: 12, cost: 48, now: 57, bought: 200, noDay: true };
const NO_PRICE: Name = { symbol: 'PYPL', shares: 10, cost: 66, now: 70, bought: 200, noPrice: true };
const BOTH = [UBER, SHOP, TXN, BHP, SNAP, SPY, STW, GLD, ZZZT, NO_DAY, NO_PRICE];
const lately = (name: Name): Name => ({ ...name, bought: 100 });

/** Not a reader of rows.json: a visitor, and the folder the pictures go in. */
const at = { path: '/portfolio/index-or-stocks', user: { id: 'visitor', email: 'visitor@example.test' }, darkToo: true };
const SHORT = 'A short stretch says little about picking.';

export const INDEX_OR_STOCKS_STATES = [
  { ...at, name: 'index-or-stocks', before: book(BOTH), open: show('compared', 'Made so far, part of your companies', SHORT, 'S&P 500 fund (SPY), ASX 200 fund (STW)', '4 not counted', 'SPY and STW', 'Yahoo Finance') },
  {
    ...at, name: 'index-or-stocks-opened', before: book(BOTH),
    open: async (page: Page) => {
      await show('compared')(page);
      for (const row of ['4 not counted', 'How this is counted']) await whole(page).locator('summary').filter({ hasText: row }).click();
      // Each one left out is named with its reason.
      for (const [symbol, why] of [['GLD', 'Another fund'], ['ZZZT', 'A code Lyra does not know'], ['CSCO', 'No purchase date saved'], ['PYPL', /price/i]] as const) {
        await expect(page.locator(`[data-not-counted="${symbol}"]`)).toContainText(why);
      }
      await expect(whole(page).getByText('Same money, same days')).toBeVisible();
      await phoneFit(page, whole(page));
    },
  },
  { ...at, name: 'index-or-stocks-three-months', before: book([UBER, TXN, SPY].map(lately)), open: show('compared', 'Held 3 months on average', SHORT) },
  { ...at, name: 'index-or-stocks-companies', before: book([UBER, SHOP, TXN]), open: show('compared', SHORT, 'Active or index') },
  { ...at, name: 'index-or-stocks-two-bars', before: book([UBER, SHOP, TXN], { priceOnly: true }), open: show('compared', SHORT, 'S&P 500, dividends left out') },
  { ...at, name: 'index-or-stocks-funds', before: book([SPY, STW]), open: show('funds', 'Your index funds', 'You hold no companies.') },
  { ...at, name: 'index-or-stocks-not-sure', before: book([SPY, { ...TXN, is: 'lost' }]), open: show('funds', 'No company Lyra could compare.', '1 not counted') },
  { ...at, name: 'index-or-stocks-none', before: book([GLD, ZZZT]), open: show('none', 'No companies to compare', '2 not counted') },
  { ...at, name: 'index-or-stocks-one-more-day', before: book([{ ...UBER, bought: 0 }]), open: show('wait', 'One more day of prices needed') },
  { ...at, name: 'index-or-stocks-nothing', before: book([]), open: show('nothing', 'Example, not yours') },
  { ...at, name: 'index-or-stocks-not-read', before: book([UBER, SPY], { unread: true }), open: show('failed', 'Nothing could be read just now', 'How this is counted') },
  {
    // The first read fails and the second never ends, so the wait is pictured without holding up the page's first load.
    ...at, name: 'index-or-stocks-waiting', before: book([UBER, SPY], { unread: true }),
    open: async (page: Page) => {
      await show('failed')(page);
      await page.route('**/api/portfolio/frame', () => new Promise<void>(() => {}));
      await whole(page).getByRole('button', { name: 'Try again' }).click();
      await show('loading', 'Reading prices for your companies and the fund.')(page);
    },
  },
];
