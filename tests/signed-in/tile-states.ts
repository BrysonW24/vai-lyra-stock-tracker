import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { closes, DAY, GENTLE, iso, phoneFit } from './fall-states';
import { reader } from './session';

/**
 * A small chart for each holding (portfolio-v3.html, frames 1c, 1g and 1h). One reader holds ten names in US dollars,
 * the other three in two currencies; their closes are answered here with made-up figures.
 */
const HELD = ['NVDA', 'MSFT', 'AAPL', 'AVGO', 'JPM', 'LLY', 'XOM', 'COST', 'KO', 'AMD', 'CBA.AX'];

const answers = (unread: string[] = []) => async (page: Page) => {
  const index = closes(GENTLE, 600, 0.5, 1825);
  await page.route('**/api/portfolio/frame', (route) =>
    route.fulfill({ json: { audPerUsd: 1.5, rateSession: iso(Date.now() - DAY), indices: { USD: index, AUD: index } } }));
  await page.route('**/api/holdings/closes', (route) =>
    route.fulfill({ json: { closes: Object.fromEntries(HELD.map((symbol, place) => [symbol, unread.includes(symbol) ? null : closes(GENTLE, 80 + place * 20, 0.6 + place * 0.08, 1825)])) } }));
};

const card = (page: Page) => page.getByRole('region', { name: 'Your holdings', exact: true });
const show = (says: string | RegExp, press?: (page: Page) => Promise<void>) => async (page: Page) => {
  await expect(card(page).getByRole('list')).toBeVisible({ timeout: 45_000 });
  await press?.(page);
  await expect(card(page).getByText(says).first()).toBeVisible();
  await phoneFit(page, card(page));
  await card(page).evaluate((el) => el.scrollIntoView({ block: 'start' }));
};
const period = (name: string) => (page: Page) => page.getByRole('radio', { name, exact: true }).first().click();

const ten = { path: '/portfolio', user: reader('charts-reader@example.test') };
export const TILE_STATES = [
  { ...ten, name: 'holding-charts', before: answers(), open: show('The dashed line is the price you paid.') },
  { ...ten, name: 'holding-charts-month', before: answers(), open: show('The dashed line is the price a month ago.', period('1M')) },
  { ...ten, name: 'holding-charts-year', before: answers(), open: show(/Over 1 year, to /, period('1Y')) },
  { ...ten, name: 'holding-charts-all', before: answers(), open: show('XOM', (page) => card(page).getByRole('button', { name: /^Show all/ }).click()) },
  { ...ten, name: 'holding-charts-one-not-read', before: answers(['NVDA']), open: show('No daily prices read') },
  { path: '/portfolio', user: reader('alerts-reader@example.test'), name: 'holding-charts-two-currencies', before: answers(), open: show('CBA.AX') },
];
