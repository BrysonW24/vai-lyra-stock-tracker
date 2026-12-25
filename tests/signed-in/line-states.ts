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

const answers = (sales: { status: number; json: unknown } = { status: 200, json: SALES }) => async (page: Page) => {
  const index = closes(GENTLE, 600, 0.5, 1825);
  await page.route('**/api/portfolio/frame', (route) =>
    route.fulfill({ json: { audPerUsd: 1.5, rateSession: ago(1), indices: { USD: index, AUD: index } } }));
  await page.route('**/api/holdings/closes', (route) =>
    route.fulfill({ json: { closes: Object.fromEntries(HELD.map((symbol, place) => [symbol, closes(GENTLE, 80 + place * 20, 0.6 + place * 0.08, 1825)])) } }));
  await page.route('**/api/holdings/actions', (route) =>
    route.fulfill({ json: { actions: Object.fromEntries(HELD.map((symbol) => [symbol, {
      currency: 'USD', splits: [], readAt: new Date().toISOString(),
      dividends: symbol === 'KO' ? [0.37, 0.63, 0.89].map((share) => ({ exDate: along(share), amount: 0.51 })) : [],
    }])) } }));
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

const at = { path: '/portfolio', user: reader('charts-reader@example.test') };
export const LINE_STATES = [
  { ...at, name: 'line-marks', before: answers(), open: show('Sold 10 ORCL') },
  { ...at, name: 'line-marks-open', before: answers(), open: show('10 ORCL at $262.40', (page) => first(page).getByRole('button', { name: /^Sold · .*ORCL/ }).click()) },
  { ...at, name: 'line-marks-dividend-open', before: answers(), open: show(/^KO, .* on 12 shares$/, (page) => first(page).getByRole('button', { name: /^Dividend · .*KO/ }).click()) },
  { ...at, name: 'line-marks-all', before: answers(), open: show('Bought XOM', (page) => list(page).getByRole('button', { name: /^Show all/ }).click()) },
  { ...at, name: 'line-marks-quiet-week', before: answers(), open: show('No purchase, sale or dividend is saved for this period.', (page) => page.getByRole('radio', { name: '1W', exact: true }).first().click()) },
  { ...at, name: 'line-marks-sales-not-read', before: answers({ status: 500, json: { ok: false } }), open: show('Your saved sales could not be read, so none are shown.') },
];
