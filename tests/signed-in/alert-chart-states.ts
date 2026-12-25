import type { Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { DAY, iso, phoneFit } from './fall-states';
import { reader } from './session';

/**
 * The alerts sheet's chart on a holding (v3 review, around the core, 5). The reader's NVDA was bought at $120 in the
 * sample rows; its closes are made up here, because a picture run reads no market data.
 */
const series = () => {
  const dates: string[] = [];
  const closes: number[] = [];
  for (let back = 60; back >= 0; back -= 1) {
    const at = Date.now() - DAY - back * DAY;
    if ([0, 6].includes(new Date(at).getUTCDay())) continue;
    dates.push(iso(at));
    closes.push(Number((118 + (60 - back) * 0.08 + 1.2 * Math.sin(back * 0.9)).toFixed(2)));
  }
  return { dates, closes, lastDayFinished: true };
};

const answers = (read: boolean) => async (page: Page) => {
  await page.route('**/api/holdings/closes', (route) =>
    read ? route.fulfill({ json: { closes: { NVDA: series() } } }) : route.fulfill({ status: 503, json: {} }));
};

const openSheet = (says: string) => async (page: Page) => {
  await page.getByRole('button', { name: 'Alerts for NVDA' }).filter({ visible: true }).first().click({ timeout: 45_000 });
  const sheet = page.getByRole('dialog', { name: /Alert me about/ });
  await expect(sheet.getByText(says)).toBeVisible({ timeout: 45_000 });
  await phoneFit(page, sheet.locator('[data-alert-chart]'));
};

const at = { path: '/portfolio', user: reader('alerts-reader@example.test') };
export const ALERT_CHART_STATES = [
  { ...at, name: 'alerts-sheet-chart', darkToo: true, before: answers(true), open: openSheet('You hear when the line enters a shaded part') },
  { ...at, name: 'alerts-sheet-chart-not-read', before: answers(false), open: openSheet('Prices could not be read just now, so no chart is drawn.') },
];
