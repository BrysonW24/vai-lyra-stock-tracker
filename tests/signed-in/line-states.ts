import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { closes, DAY, GENTLE, iso, phoneFit } from './fall-states';
import { reader } from './session';

/**
 * Marks on your line, and On your line under the chart (portfolio-v3.html, frames 1 and 1a). The reader holds ten names
 * in US dollars, all bought on BOUGHT; their closes, sales and dividends are answered here with made-up figures. Each day is
 * a share of the way from BOUGHT to now, so one sale, one dividend, the other sale and the purchase stand clear of each
 * other whatever day the pictures are drawn. The other two ex-dates are too close to a sale and are only in the list.
 */
const HELD = ['NVDA', 'MSFT', 'AAPL', 'AVGO', 'JPM', 'LLY', 'XOM', 'COST', 'KO', 'AMD'];
const ago = (days: number) => iso(Date.now() - days * DAY);
/** The purchase day rows.json gives this reader's holdings. */
const BOUGHT = Date.parse('2026-02-03');
const along = (share: number) => iso(BOUGHT + share * (Date.now() - BOUGHT));
const sale = (id: string, symbol: string, shares: number, price: number, soldOn: string) =>
  ({ id, symbol, currency: 'USD', shares, price, brokerage: null, soldOn, savedAt: `${ago(1)}T00:00:00Z`, broker: 'CommSec' });
const SALES = { ok: true, sales: [sale('s1', 'ORCL', 10, 262.4, along(0.93)), sale('s2', 'NVDA', 5, 171.5, along(0.33))] };

type Paid = Array<{ exDate: string; amount: number }>;
/** What each name paid. Null is a name that could not be read. */
const ON_THE_LINE = (symbol: string): Paid | null => (symbol === 'KO' ? [0.37, 0.63, 0.89].map((share) => ({ exDate: along(share), amount: 0.51 })) : []);

const answers = (sales: { status: number; json: unknown } = { status: 200, json: SALES }, paid: ((symbol: string) => Paid | null) | 'waits' = ON_THE_LINE) => async (page: Page) => {
  const index = closes(GENTLE, 600, 0.5, 1825);
  await page.route('**/api/portfolio/frame', (route) =>
    route.fulfill({ json: { audPerUsd: 1.5, rateSession: ago(1), indices: { USD: index, AUD: index } } }));
  await page.route('**/api/holdings/closes', (route) =>
    route.fulfill({ json: { closes: Object.fromEntries(HELD.map((symbol, place) => [symbol, closes(GENTLE, 80 + place * 20, 0.6 + place * 0.08, 1825)])) } }));
  await page.route('**/api/holdings/actions', async (route) => {
    if (paid === 'waits') return;
    await route.fulfill({ json: { actions: Object.fromEntries(HELD.map((symbol) => {
      const dividends = paid(symbol);
      return [symbol, dividends && { currency: 'USD', splits: [], readAt: new Date().toISOString(), dividends }];
    })) } });
  });
  await page.route('**/api/portfolio/sales', (route) => route.fulfill(sales));
};

const list = (page: Page) => page.getByRole('region', { name: 'On your line' });
const first = (page: Page) => page.locator('[data-against-index]');
/** Every mark can be pressed by itself, and an opened mark's words stay inside the card. */
async function marksFit(page: Page) {
  const at = await first(page).locator('[data-pin] button').evaluateAll((all) => all.map((mark) => mark.getBoundingClientRect()).map(({ left, right, height }) => ({ left, right, height })).sort((a, b) => a.left - b.left));
  for (const [place, mark] of at.entries()) {
    expect.soft(mark.height, 'a mark is 44px to press').toBeGreaterThanOrEqual(43.5);
    if (place > 0) expect.soft(mark.left, 'two marks share a press').toBeGreaterThanOrEqual(at[place - 1]!.right - 0.5);
  }
  const label = first(page).locator('[data-pin-label] > span').nth(1);
  if (await label.count()) {
    const card = (await first(page).boundingBox())!;
    const words = (await label.boundingBox())!;
    expect.soft(words.x, 'the words leave the card').toBeGreaterThanOrEqual(card.x);
    expect.soft(words.x + words.width, 'the words leave the card').toBeLessThanOrEqual(card.x + card.width);
  }
  await phoneFit(page, first(page));
  await phoneFit(page, list(page));
}
const show = (says: string | RegExp, press?: (page: Page) => Promise<void>) => async (page: Page) => {
  await expect(list(page)).toBeVisible({ timeout: 45_000 });
  await press?.(page);
  await expect(page.locator('main').first().getByText(says).first()).toBeVisible();
  await marksFit(page);
  await first(page).evaluate((el) => el.scrollIntoView({ block: 'start' }));
};

/**
 * Dividends coming (portfolio-v3.html, frame 1e). The card looks 92 days on from last year's dates, and the three
 * payments above fall outside that, so these names are given three years of their own: every so many days, the newest
 * `last` days ago. JPM pays monthly, for the longest line; NVDA comes to under $1; XOM stopped; COST also paid a special.
 */
const every = (days: number, last: number, amount: number): Paid =>
  Array.from({ length: Math.floor((1095 - last) / days) + 1 }, (_, turn) => ({ exDate: ago(last + turn * days), amount }));
const PAID: Record<string, Paid | null> = {
  NVDA: every(91, 15, 0.01), MSFT: every(91, 70, 0.91), AAPL: every(91, 45, 0.26), AVGO: every(91, 5, 0.65), JPM: every(30, 12, 0.5),
  LLY: every(91, 33, 1.73), XOM: every(91, 240, 1.03), COST: [...every(91, 55, 1.47), { exDate: ago(340), amount: 15 }], KO: every(91, 25, 0.51), AMD: null,
};
const coming = (says: string | RegExp, press?: (card: ReturnType<typeof list>) => Promise<void>) => async (page: Page) => {
  const card = page.getByRole('region', { name: 'Dividends coming' });
  await expect(card).toContainText(says, { timeout: 45_000 });
  await press?.(card);
  await phoneFit(page, card);
  await card.evaluate((el) => el.scrollIntoView({ block: 'center' }));
};

const at = { path: '/portfolio', user: reader('charts-reader@example.test') };
export const LINE_STATES = [
  { ...at, name: 'line-marks', before: answers(), open: show('Sold 10 ORCL') },
  { ...at, name: 'line-marks-open', before: answers(), open: show('10 ORCL at US$262.40', (page) => first(page).getByRole('button', { name: /^Sold · .*ORCL/ }).click()) },
  { ...at, name: 'line-marks-dividend-open', before: answers(), open: show(/^KO, .* on 12 shares$/, (page) => first(page).getByRole('button', { name: /^Dividend · .*KO/ }).click()) },
  { ...at, name: 'line-marks-all', before: answers(), open: show('Bought XOM', (page) => list(page).getByRole('button', { name: /^Show all/ }).click()) },
  { ...at, name: 'line-marks-quiet-week', before: answers(), open: show('No purchase, sale or dividend is saved for this period.', (page) => page.getByRole('radio', { name: '1W', exact: true }).first().click()) },
  { ...at, name: 'line-marks-sales-not-read', before: answers({ status: 500, json: { ok: false } }), open: show('Your saved sales could not be read, so none are shown.') },
  { ...at, name: 'dividends-coming', darkToo: true, before: answers(undefined, (symbol) => PAID[symbol] ?? null), open: coming('COST: a one-off dividend last year is left out.') },
  {
    ...at, name: 'dividends-coming-all', before: answers(undefined, (symbol) => PAID[symbol] ?? null),
    open: coming('XOM: no dividend when one was last due', async (card) => {
      await card.getByRole('button', { name: 'Show all 8 holdings with a dividend coming' }).click();
      await expect(card.getByRole('list', { name: 'Dividends by holding' }).getByRole('listitem')).toHaveCount(8);
    }),
  },
  // The grey shape, and the one line that can take its place: set side by side, they show how far the list below moves.
  { ...at, name: 'dividends-coming-waiting', before: answers(undefined, 'waits'), open: coming('Reading dividends') },
  { ...at, name: 'dividends-coming-none', before: answers(undefined, () => []), open: coming('None of your holdings paid a dividend in the last year.') },
];
