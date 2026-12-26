import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { DAY, iso, phoneFit } from './fall-states';
import { reader } from './session';

/**
 * The alerts sheet's chart on a holding (v3 review, around the core, 5). The reader's NVDA was bought at $120 in the
 * sample rows; its closes are made up here, because a picture run reads no market data.
 */
const series = (from = 118) => {
  const dates: string[] = [];
  const closes: number[] = [];
  for (let back = 60; back >= 0; back -= 1) {
    const at = Date.now() - DAY - back * DAY;
    if ([0, 6].includes(new Date(at).getUTCDay())) continue;
    dates.push(iso(at));
    closes.push(Number(((from / 118) * (118 + (60 - back) * 0.08 + 1.2 * Math.sin(back * 0.9))).toFixed(2)));
  }
  return { dates, closes, lastDayFinished: true };
};

const answers = (read: boolean) => async (page: Page) => {
  await page.route('**/api/holdings/closes', (route) =>
    read ? route.fulfill({ json: { closes: { NVDA: series() } } }) : route.fulfill({ status: 503, json: {} }));
};

/** What the account's own read says, changed: its other answers stay as the app gives them. */
const account = (change: (answer: { preferences: object }) => object) => async (page: Page) => {
  await answers(true)(page);
  await page.route('**/api/notifications', async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    const response = await route.fetch();
    const answer = await response.json();
    await route.fulfill({ response, json: { ...answer, ...change(answer) } });
  });
};

const openSheet = (says: string, symbol = 'NVDA') => async (page: Page) => {
  await page.getByRole('button', { name: `Alerts for ${symbol}` }).filter({ visible: true }).first().click({ timeout: 45_000 });
  const sheet = page.getByRole('dialog', { name: /Alert me about/ });
  await expect(sheet.getByText(says)).toBeVisible({ timeout: 45_000 });
  await sheet.getByText(says).scrollIntoViewIfNeeded();
  await phoneFit(page, sheet.locator('[data-alert-chart]'));
};

const at = { path: '/portfolio', user: reader('alerts-reader@example.test') };
export const ALERT_CHART_STATES = [
  { ...at, name: 'alerts-sheet-chart', darkToo: true, before: answers(true), open: openSheet('You hear when the line enters a shaded part') },
  { ...at, name: 'alerts-sheet-chart-not-read', before: answers(false), open: openSheet('Prices could not be read just now, so no chart is drawn.') },
  {
    // Up 10% came up this month and so did down 15%: each is used, and holds the smaller ones the same way back.
    ...at, name: 'alerts-sheet-chart-used', darkToo: true,
    before: account(() => ({ movesUsed: { NVDA: [{ step: 10, recent: true }, { step: -15, recent: true }] } })),
    open: openSheet('Held back for now: -10%, -5%, +5%.'),
  },
  {
    ...at, name: 'alerts-sheet-chart-important-only', darkToo: true,
    before: account(({ preferences }) => ({ preferences: { ...preferences, alertMode: 'quiet' } })),
    open: openSheet('You chose only the important ones, so these are not sent.'),
  },
];

/**
 * A price level on the chart, for charts.shots.ts: a level is only drawn once its share splits are checked, and the copy
 * of the app those pictures come from answers that. It is in whole dollars on a holding, between its own lines, and has
 * cents on a watched name, where it is the longest name the margin takes.
 */
const level = (symbol: string, from: number, name: RegExp) => async (page: Page) => {
  await page.route('**/api/holdings/closes', (route) => route.fulfill({ json: { closes: { [symbol]: series(from) } } }));
  await openSheet('You hear when the line enters a shaded part', symbol)(page);
  await expect(page.locator('[data-level-name]').filter({ hasText: name })).toBeVisible();
};
export const ALERT_LEVEL_FRAMES = [
  { name: 'alerts-sheet-level', path: '/portfolio', open: level('NVDA', 118, /117$/) },
  // Four sizes in the chart's card with prices over a thousand dollars.
  { name: 'alerts-sheet-level-long', path: '/portfolio', open: level('LLY', 1190, /^Level$/) },
  { name: 'alerts-sheet-level-cents', path: '/watchlist', open: level('MSFT', 412, /408\.50$|^Level$/) },
].map((frame) => ({ ...frame, user: reader('levels-reader@example.test'), chart: (page: Page) => page.locator('main'), noMap: true }));
