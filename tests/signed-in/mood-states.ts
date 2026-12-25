import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { phoneFit } from './fall-states';
import { reader } from './session';

/**
 * Market mood (market-mood-second-v3.html look 1 and market-mood-states-v3.html): the page itself on the made-up row
 * the weekday job would store, then each state on made-up readings. The states drawn in dark are pictured in dark at every width.
 */
const user = reader('alerts-reader@example.test');
const shows = (says: string | RegExp, then?: (page: Page) => Promise<void>) => async (page: Page) => {
  await expect(page.getByText(says).locator('visible=true').first()).toBeVisible({ timeout: 30_000 });
  await then?.(page);
  await phoneFit(page, page.locator('[data-mood-state]'));
};
const state = (name: string, says: string | RegExp, then?: (page: Page) => Promise<void>, darkToo = false) => ({
  name: `market-mood-${name}`, path: `/visual-library/market-mood?state=${name}`, user, darkToo, open: shows(says, then),
});

/** Every card on Home is one height whatever the row says, and none of its words is cut or on a second line. */
const oneHeight = async (page: Page) => {
  const rows = await page.locator('[data-mood-row]').evaluateAll((all) => all.map((row) => ({
    height: Math.round(row.getBoundingClientRect().height),
    says: row.textContent,
    size: `${row.scrollWidth} by ${row.scrollHeight} in ${row.clientWidth} by ${row.clientHeight}`,
    wide: [...row.querySelectorAll('span')].filter((el) => el.scrollWidth > el.clientWidth && el.clientWidth > 0).map((el) => `${el.textContent}: ${el.scrollWidth} in ${el.clientWidth}`),
    over: [row, ...row.querySelectorAll('span')].some((el) => el.scrollWidth > el.clientWidth && el.clientWidth > 0) || row.scrollHeight > row.clientHeight,
  })));
  expect(new Set(rows.map(({ height }) => height)).size, JSON.stringify(rows)).toBe(1);
  expect(rows.filter(({ over }) => over)).toEqual([]);
};

export const MOOD_STATES = [
  { name: 'market-mood', path: '/world/mood', user, darkToo: true, open: shows('A mood gauge, not a signal to buy or sell.') },
  {
    name: 'market-mood-how-it-works', path: '/world/mood', user,
    open: shows('A mood gauge, not a signal to buy or sell.', async (page) => {
      await page.locator('summary').filter({ hasText: 'How it works' }).click();
      await expect(page.getByRole('heading', { name: 'What each part asks' })).toBeVisible();
    }),
  },
  state('reading', 'A mood gauge, not a signal to buy or sell.'),
  state('first-days', 'A mood gauge, not a signal to buy or sell.'),
  state('first-weeks', 'A mood gauge, not a signal to buy or sell.'),
  state('four-parts', 'From 4 of 5 parts.', undefined, true),
  state('no-reading', 'No reading for this close'),
  state('failed', 'Market mood could not be read just now.'),
  state('empty', 'There is no reading yet.'),
  { name: 'market-mood-loading', path: '/visual-library/market-mood?state=loading', user, darkToo: true },
  state('home', 'Market mood', oneHeight, true),
  state('board', 'From 4 of 5 parts', undefined, true),
];
