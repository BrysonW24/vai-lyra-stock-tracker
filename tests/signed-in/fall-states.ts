import type { Locator, Page } from '@playwright/test';
import { expect } from '../e2e/support';
import { reader } from './session';

/**
 * How far down from the top, in each state chart-drawdown-v3.html draws. The reader holds three names; their closes, the
 * exchange rate and the limit are answered here with made-up figures, because a picture run reads no market data.
 */
export const DAY = 86_400_000;
export const iso = (at: number) => new Date(at).toISOString().slice(0, 10);

/** Days back from the last close, and where the price stood against its high. */
type Shape = Array<[number, number]>;
const YEARS: Shape = [[1825, 0.42], [900, 0.7], [560, 0.66], [345, 0.93], [250, 0.84], [170, 0.99], [140, 0.88], [70, 0.97]];
export const GENTLE: Shape = [...YEARS, [12, 1], [0, 0.92]];
const DEEP: Shape = [...YEARS, [48, 1], [18, 0.8], [9, 0.72], [0, 0.77]];

/** Weekday closes along a shape, with a small regular wobble that never makes a new high. `hard` widens or narrows a name's falls. */
export function closes(shape: Shape, high: number, hard: number, days: number) {
  const end = Date.now() - DAY;
  const dates: string[] = [];
  const prices: number[] = [];
  for (let back = days; back >= 0; back--) {
    const at = end - back * DAY;
    if ([0, 6].includes(new Date(at).getUTCDay())) continue;
    const next = shape.findIndex(([day]) => day <= back);
    const [d1, v1] = shape[next]!;
    const [d0, v0] = shape[Math.max(0, next - 1)]!;
    const level = d0 === d1 ? v1 : v0 + ((v1 - v0) * (d0 - back)) / (d0 - d1);
    const wobble = level < 0.98 && back > 0 ? 0.008 * Math.sin(back * 1.7) : 0;
    dates.push(iso(at));
    prices.push(Number((high * (1 - (1 - level) * hard + wobble)).toFixed(2)));
  }
  return { dates, closes: prices, lastDayFinished: true };
}

interface Scene {
  shape?: Shape;
  /** How many days of closes there are. */
  days?: number;
  /** What the limit's route answers. */
  limit?: Record<string, unknown>;
  unread?: boolean;
}
const TWENTY = { ok: true, limitPct: 20 };

const answers = ({ shape = GENTLE, days = 1825, limit = TWENTY, unread = false }: Scene) => async (page: Page) => {
  const index = closes(GENTLE, 600, 0.5, days);
  await page.route('**/api/portfolio/frame', (route) =>
    route.fulfill({ json: { audPerUsd: 1.5, rateSession: iso(Date.now() - DAY), indices: { USD: index, AUD: index } } }));
  await page.route('**/api/holdings/closes', (route) =>
    unread
      ? route.fulfill({ status: 503, json: {} })
      : route.fulfill({ json: { closes: { NVDA: closes(shape, 190, 1.25, days), MSFT: closes(shape, 480, 0.6, days), 'CBA.AX': closes(shape, 170, 0.95, days) } } }));
  await page.route('**/api/account/fall-limit', (route) => route.fulfill({ json: limit }));
};

/** On a phone every control in the piece is 44px or more, and the page never moves sideways. Said, without stopping the picture. */
export async function phoneFit(page: Page, piece: Locator) {
  const width = page.viewportSize()!.width;
  if (width >= 700) return;
  const small = await piece.locator('button:visible, a:visible, input:visible').evaluateAll((all) =>
    all.map((el) => ({ says: el.getAttribute('aria-label') ?? el.textContent, box: el.getBoundingClientRect() }))
      .filter(({ box }) => box.height < 43.5 || box.width < 43.5)
      .map(({ says, box }) => `${says} ${Math.round(box.width)}x${Math.round(box.height)}`));
  expect.soft(small, 'smaller than 44px').toEqual([]);
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth), 'moves sideways').toBeLessThanOrEqual(width);
}

const yours = (page: Page) => page.getByRole('region', { name: 'How far below your peak' });
const show = (says: string | RegExp) => async (page: Page) => {
  await expect(yours(page).getByText(says).first()).toBeVisible({ timeout: 45_000 });
  await phoneFit(page, page.locator('main').first().getByRole('region', { name: /below (your|its own) peak$/ }));
  await yours(page).evaluate((el) => el.scrollIntoView({ block: 'center' }));
};

const user = reader('alerts-reader@example.test');
const at = { path: '/portfolio', user };
export const FALL_STATES = [
  { ...at, name: 'fall-with-limit', before: answers({}), open: show('Your limit is -20%') },
  { ...at, name: 'fall-no-limit', before: answers({ limit: { ok: true, limitPct: null } }), open: show('Set it') },
  { ...at, name: 'fall-past-limit', before: answers({ shape: DEEP }), open: show(/Past your 20% limit since/) },
  { ...at, name: 'fall-few-days', before: answers({ days: 8 }), open: show(/Below your peak/) },
  { ...at, name: 'fall-not-read', before: answers({ unread: true }), open: show('Your past prices did not load.') },
  { ...at, name: 'fall-limit-not-kept-yet', before: answers({ limit: { ok: false, unavailable: true } }), open: show(/can't be saved yet/) },
  {
    ...at, name: 'fall-limit-sheet', before: answers({ limit: { ok: true, limitPct: null } }),
    open: async (page: Page) => {
      await yours(page).getByRole('button', { name: 'Set it' }).click({ timeout: 45_000 });
      const box = page.getByRole('textbox', { name: 'Percent below your peak' });
      await expect(box).toHaveValue('');
      await phoneFit(page, page.getByRole('dialog'));
    },
  },
  {
    ...at, name: 'fall-one-name', before: answers({ shape: DEEP }),
    open: async (page: Page) => {
      await page.getByRole('list', { name: 'Your names' }).getByRole('button').first().click({ timeout: 45_000 });
      await expect(page.getByRole('button', { name: 'Back to Portfolio' })).toBeVisible();
      await phoneFit(page, page.locator('main').first());
    },
  },
  {
    name: 'fall-stock-page', path: '/tickers/NVDA', user, before: answers({}),
    open: async (page: Page) => {
      const card = page.getByRole('region', { name: 'NVDA below its own peak' });
      await expect(card.getByText(/Below its peak now/)).toBeVisible({ timeout: 45_000 });
      await phoneFit(page, card);
      await card.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    },
  },
];
