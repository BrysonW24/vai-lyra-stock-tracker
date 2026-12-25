import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { DAY, iso, phoneFit } from './fall-states';
import { reader } from './session';

/** New or lasting (kit-charts-lyra-draw-1-v3.html, 3), opened under the list on Watchlist and on Portfolio, with made-up closes. */

/** Each name's price three months, a month, a week and a day back, against 100 now. One turned up, one down, and one runs far. */
const PATHS = [[108, 96, 97, 98.9], [82, 104, 103, 100.6], [48, 71, 88, 97], [101, 100.4, 99.6, 100.02], [131, 118, 109, 102.4]];

function series(path: number[]) {
  const end = Date.now() - DAY;
  const dates: string[] = [];
  const closes: number[] = [];
  for (let back = 250; back >= 0; back--) {
    if ([0, 6].includes(new Date(end - back * DAY).getUTCDay())) continue;
    dates.push(iso(end - back * DAY));
    closes.push(back > 45 ? path[0]! : back > 14 ? path[1]! : path[2]!);
  }
  closes[closes.length - 2] = path[3]!;
  closes[closes.length - 1] = 100;
  return { dates, closes, lastDayFinished: true };
}

const answers = (how: 'read' | 'lost' | 'waits') => async (page: Page) => {
  await page.route('**/api/holdings/closes', async (route) => {
    if (how === 'waits') return;
    if (how === 'lost') return route.fulfill({ status: 503, json: {} });
    const { symbols } = route.request().postDataJSON() as { symbols: string[] };
    // The last name is not read, so the dash is in the picture.
    return route.fulfill({ json: { closes: Object.fromEntries(symbols.map((symbol, place) => [symbol, symbols.length > 2 && place === symbols.length - 1 ? null : series(PATHS[place % PATHS.length]!)])) } });
  });
};

const show = (how: 'read' | 'lost' | 'waits') => async (page: Page) => {
  // The row itself is pressed, as every other opening row is in these tests.
  await page.locator('summary').filter({ hasText: 'New or lasting' }).click({ timeout: 20_000 });
  const grid = page.locator('[data-new-or-lasting]');
  if (how === 'read') await expect(grid.getByText('Daily closes: Yahoo Finance')).toBeVisible();
  else if (how === 'lost') await expect(grid.getByRole('button', { name: 'Try again' })).toBeVisible();
  else await expect(grid.locator('table[aria-busy]')).toBeVisible();
  await phoneFit(page, grid);
  const cut = await grid.locator('td, th').evaluateAll((cells) => cells.filter((cell) => cell.scrollWidth > cell.clientWidth + 1).map((cell) => cell.textContent));
  expect.soft(cut, 'a figure runs out of its box').toEqual([]);
  await grid.evaluate((el) => el.scrollIntoView({ block: 'center' }));
};

const user = reader('charts-reader@example.test');
export const SPAN_STATES = [
  { name: 'new-or-lasting-portfolio', path: '/portfolio', user, before: answers('read'), open: show('read') },
  { name: 'new-or-lasting-watchlist', path: '/watchlist', user: reader('alerts-reader@example.test'), before: answers('read'), open: show('read') },
  { name: 'new-or-lasting-waiting', path: '/portfolio', user, before: answers('waits'), open: show('waits') },
  { name: 'new-or-lasting-not-read', path: '/portfolio', user, before: answers('lost'), open: show('lost') },
];
