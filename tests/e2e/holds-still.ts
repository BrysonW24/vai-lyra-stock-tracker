import type { Browser, Page } from '@playwright/test';
import { expect, expectNoCrash } from './support';

/**
 * Home never moves under a finger. The setup row used to arrive after the first paint and push the rest of Home down, so
 * a tap on an idea landed on nothing (25 Dec, Safari's engine). Five readers open Home here at every width, with the
 * app's own files held back until the first drawing has been on screen, and everything that can be pressed is watched
 * on every frame from then on. Run without accounts (home-holds-still.e2e.ts) and with them (tests/signed-in), in both engines.
 *
 * With accounts, the server knows every card, so everything on a phone's screen is watched once the whole page has
 * been sent, and the row and what is beside and above it from the first frame. Without them the book and the
 * watchlist are read in the browser and still change height as they arrive, which moves what is under them: there, the top
 * of Home as far as Your book is watched, and that the row itself is right in the first drawing. For someone signed in
 * the Telegram card is lower than the first screen, so it and the room it takes are measured on their own.
 */
export type Build = 'accounts' | 'solo';
const COOKIE: Record<Build, string> = { accounts: 'lyra_demo', solo: 'lyra_onboarded' };
export const WIDTHS = [320, 375, 430, 1280] as const;

const SETUP = JSON.stringify({ onboarded: true, tradedBefore: 'yes', experienceLevel: 'intermediate', riskComfort: 'balanced', portfolioCount: 1, watchlistCount: 1, skipped: [] });
const TOUR_SEEN = { 'lyra.tourSeen': 'true' };

export interface Reader {
  who: string;
  kept: Record<string, string> | 'blocked';
  /** Whether "Finish setting up" is on Home for them. */
  row: boolean;
  /** Whether the Telegram card is on Home for them. Left out where Home has none to draw. */
  telegram?: boolean;
  /** Holdings and names were kept in this browser, so on the main site it opens on Mine. */
  mine?: true;
  /** Signs them in. Left out for a visitor. */
  signIn?: (page: Page) => Promise<void>;
}
export const READERS: Reader[] = [
  { who: 'someone new', kept: {}, row: true },
  { who: 'someone who put the setup row away', kept: { ...TOUR_SEEN, 'lyra.gettingStartedDismissed': 'true' }, row: false },
  {
    who: 'someone who finished setup',
    kept: {
      ...TOUR_SEEN,
      'lyra.onboarding.summary': SETUP,
      'lyra.portfolio.holdings': JSON.stringify([{ symbol: 'NVDA', quantity: 2, averageBuyPrice: 100 }]),
      'lyra.watchlist.items': JSON.stringify([{ symbol: 'AMD' }]),
    },
    row: false,
    mine: true,
  },
  { who: 'someone whose browser keeps nothing', kept: 'blocked', row: true },
];

/** `lower`: in a card under the row, which can be sent after the page has begun to show (the market map is). */
interface Seen { [what: string]: { top: number; left: number; lower: boolean } }
declare global {
  interface Window { holdsStill: { first: Seen; moved: string[]; now: () => Seen } }
}

type Watched = 'screen' | 'beside the row' | 'above the row';
/** Runs in the page before anything else: notes where each thing that can be pressed first was, and every move after. */
function watch(part: Watched) {
  const now = () => {
    const seen: Seen = {};
    const times: Record<string, number> = {};
    for (const thing of document.querySelectorAll('main a, main button, main summary')) {
      // A tape moves by design, so what rides on it is not watched.
      if (thing.closest('[role="dialog"], [data-tape]')) continue;
      const box = thing.getBoundingClientRect();
      if (!box.width || !box.height) continue;
      // A laptop sets its lower cards in two columns once the app starts. That is not the setup row's doing, so there
      // the row, the cards beside it and everything above are watched.
      const card = thing.closest('[data-widget]')?.getAttribute('data-widget');
      const lower = Boolean(card) && card !== 'book' && card !== 'needs-you';
      if (part !== 'screen' && lower) continue;
      if (part === 'above the row' && (card === 'needs-you' || thing.closest('[data-after-book]'))) continue;
      const name = `${thing.tagName.toLowerCase()} ${thing.getAttribute('href') ?? thing.getAttribute('aria-label') ?? (thing.tagName === 'SUMMARY' ? 'row' : thing.textContent)}`;
      times[name] = (times[name] ?? 0) + 1;
      seen[`${name} #${times[name]}`] = { top: box.top + scrollY, left: box.left, lower };
    }
    return seen;
  };
  const state: Window['holdsStill'] = { first: {}, moved: [], now };
  window.holdsStill = state;
  const frame = () => {
    requestAnimationFrame(frame);
    // Nothing is on screen until the page's styles are in.
    if (!document.body || !getComputedStyle(document.documentElement).getPropertyValue('--lyra-well')) return;
    const whole = document.documentElement.hasAttribute('data-first-drawn');
    for (const [what, at] of Object.entries(now())) {
      const was = state.first[what];
      // Until all of the page has been sent, a lower card may still be on its way in. The row and what is beside and above it may not move at all.
      if (at.lower && !whole) {
        state.first[what] = at;
        continue;
      }
      if (!was) {
        // Once the first drawing is whole, a new thing on screen is as bad as one that moved.
        if (at.top < innerHeight && whole) state.moved.push(`${what} arrived at ${Math.round(at.top)}`);
        state.first[what] = at;
      } else if (was.top < innerHeight && (Math.abs(was.top - at.top) >= 1 || Math.abs(was.left - at.left) >= 1)) {
        state.moved.push(`${what} went from ${was.left.toFixed(1)}, ${was.top.toFixed(1)} to ${at.left.toFixed(1)}, ${at.top.toFixed(1)}`);
        state.first[what] = at;
      }
    }
  };
  requestAnimationFrame(frame);
}

/** Opens Home as `reader` in a browser of their own, and stops at the first drawing. `start` lets the app's files through. */
export async function openHome(browser: Browser, reader: Reader, width: number, build: Build, ready?: (page: Page) => Promise<void>) {
  const laptop = width >= 1100;
  const context = await browser.newContext({ viewport: { width, height: 800 }, hasTouch: !laptop, isMobile: false, timezoneId: 'Australia/Sydney', locale: 'en-AU' });
  const page = await context.newPage();
  if (reader.signIn) await reader.signIn(page);
  else await context.addCookies([{ name: COOKIE[build], value: '1', domain: 'localhost', path: '/' }]);
  if (reader.mine) await context.addCookies(['lyra_tour_book', 'lyra_tour_names'].map((name) => ({ name, value: 'mine', domain: 'localhost', path: '/' })));
  await page.addInitScript((kept) => {
    if (kept === 'blocked') {
      Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } });
    } else for (const [name, value] of Object.entries(kept)) window.localStorage.setItem(name, value);
  }, reader.kept);
  const watched: Watched = build === 'solo' ? 'above the row' : laptop ? 'beside the row' : 'screen';
  await page.addInitScript(watch, watched);

  let start = () => {};
  const started = new Promise<void>((resolve) => { start = resolve; });
  await page.route((url) => url.hostname !== 'localhost' && url.hostname !== '127.0.0.1', (route) => route.fulfill({ status: 200, body: '', contentType: 'text/plain' }));
  await page.route('**/_next/static/chunks/**/*.js*', async (route) => { await started; await route.continue(); });
  await ready?.(page);
  const sent = await (await page.goto('/', { waitUntil: 'domcontentloaded' }))!.text();
  await expect(page.locator('[data-home-widgets] [data-widget="book"]')).toBeVisible();
  // A card sent late is held back for a moment after it arrives, so being sent is not being on screen. React marks the
  // place of each with a template, and brings its content in a hidden box; both go when the card shows.
  if (sent.includes('<!--$?-->')) expect(sent, 'the marks of a late card have changed, so nothing would be waited for').toMatch(/<template id="B:/);
  await page.waitForFunction(() => !document.querySelector('template[id^="B:"], div[hidden][id^="S:"]'));
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => {
    // What a lower card showed on its way in, and no longer does, was never part of the first drawing.
    const { first, now } = window.holdsStill;
    const here = now();
    for (const [what, at] of Object.entries(first)) if (at.lower && !here[what]) delete first[what];
    document.documentElement.setAttribute('data-first-drawn', '');
    done();
  }))));
  return { page, start, close: () => context.close() };
}

const row = (page: Page) => page.locator('summary').filter({ hasText: 'Finish setting up' });
/** The day beside Customise is written by the app, so it says the app has started. */
const started = (page: Page) => expect(page.locator('main div:has(> button[aria-label="Refresh data"]) p')).toHaveText(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d/);

/** The Telegram card, and the room from the card above it to the one under it. */
const telegram = (page: Page) => page.evaluate(() => {
  const cards = [...document.querySelectorAll('[data-home-widgets] [data-widget]')].map((card) => ({ id: card.getAttribute('data-widget'), box: card.getBoundingClientRect() }));
  const at = cards.findIndex(({ id }) => id === 'telegram');
  const above = cards.slice(0, Math.max(at, 0)).reverse().find(({ box }) => box.height > 0);
  const under = cards.slice(at + 1).find(({ box }) => box.height > 0);
  return { height: Math.round(cards[at]?.box.height ?? 0), above: above?.id, under: under?.id, room: above && under ? Math.round(under.box.top - above.box.bottom) : null };
});

async function expectStill(page: Page, reader: Reader) {
  expect(Object.keys(await page.evaluate(() => window.holdsStill.first)).length, 'things to press were watched').toBeGreaterThan(1);
  const moved = await page.evaluate(() => window.holdsStill.moved);
  expect(moved, `Home moved under ${reader.who}`).toEqual([]);
  // Nothing they could have been reaching for has gone.
  expect(await page.evaluate(() => {
    const left = window.holdsStill.now();
    return Object.entries(window.holdsStill.first).filter(([what, at]) => at.top < innerHeight && !left[what]).map(([what]) => what);
  })).toEqual([]);
}

export async function homeHoldsStill(browser: Browser, reader: Reader, width: number, build: Build) {
  const { page, start, close } = await openHome(browser, reader, width, build);
  // Right in the first drawing, before the app has started.
  if (reader.row) await expect(row(page)).toBeVisible();
  else await expect(row(page).filter({ visible: true })).toHaveCount(0);
  const card = reader.telegram === undefined ? null : await telegram(page);
  if (card) expect(card.height > 0, 'the Telegram card in the first drawing').toBe(reader.telegram);
  start();
  await started(page);
  await page.waitForTimeout(1500);
  await expectNoCrash(page);
  await expect(row(page)).toHaveCount(reader.row ? 1 : 0);
  await expectStill(page, reader);
  // A laptop sets these cards in two columns once the app starts, so the room between them is a phone's to keep.
  if (card && width < 1100) expect(await telegram(page), 'the Telegram card and its room').toEqual(card);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(0);
  await close();
}

/** Closes the quick tour and presses at once where something to press was before it closed. */
export async function pressAsTheTourCloses(browser: Browser, width: number, build: Build) {
  const reader = READERS[0]!;
  const { page, start, close } = await openHome(browser, reader, width, build);
  const aim = async () => (await page.locator('main a[href="/education?track=beginner"]').filter({ visible: true }).first().boundingBox())!;
  let box = await aim();
  start();
  const tour = page.getByRole('dialog', { name: /^Quick tour/ });
  await expect(tour).toBeVisible();
  // Solo's book has just been read, so there the aim is taken with the tour open.
  if (build === 'solo') box = await aim();
  await tour.getByRole('button', { name: 'Skip tour' }).click();
  const at = [box.x + box.width / 2, box.y + box.height / 2] as const;
  if (width >= 1100) await page.mouse.click(...at);
  else await page.touchscreen.tap(...at);
  await expect(page).toHaveURL(/\/education\?track=beginner$/);
  await close();
}

const dated = (who: string, ...symbols: string[]): Reader => ({
  who,
  kept: {
    ...TOUR_SEEN,
    'lyra.onboarding.summary': SETUP,
    'lyra.gettingStartedDismissed': 'true',
    'lyra.portfolio.holdings': JSON.stringify(symbols.map((symbol) => ({ symbol, quantity: 10, averageBuyPrice: 100, purchaseDate: '2026-01-05' }))),
  },
  row: false,
});
const IN_US_DOLLARS = dated('someone with US shares', 'NVDA', 'MSFT');
/** Two kinds of holdings, each bought on a known day: the first card draws a chart for one and says why not for the other. */
export const DATED = [IN_US_DOLLARS, dated('someone with US and Australian shares', 'NVDA', 'CBA.AX')];

/** Every price the card reads, made up, rising a little each day to yesterday. */
async function madeUpPrices(page: Page) {
  const dates = Array.from({ length: 400 }, (_, at) => new Date(Date.now() - (400 - at) * 86_400_000).toISOString().slice(0, 10));
  const rising = (from: number, by: number) => ({ dates, closes: dates.map((_, at) => from + at * by) });
  const asked = (body: string | null) => (JSON.parse(body ?? '{}') as { symbols: string[] }).symbols;
  await page.route('**/api/portfolio/frame', (route) => route.fulfill({ json: { audPerUsd: 1.5, rateSession: dates.at(-1), indices: { USD: rising(100, 0.05), AUD: rising(100, 0.02) }, funds: { USD: null, AUD: null }, rates: { dates, audPerUsd: dates.map((_, at) => 1.5 + at * 0.0001), source: 'European Central Bank', readOn: dates.at(-1) } } }));
  await page.route('**/api/holdings/closes', (route) => route.fulfill({ json: { closes: Object.fromEntries(asked(route.request().postData()).map((symbol) => [symbol, rising(100, 0.1)])) } }));
  await page.route('**/api/holdings/actions', (route) => route.fulfill({ json: { actions: Object.fromEntries(asked(route.request().postData()).map((symbol) => [symbol, { currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', splits: [], dividends: [], closes: {} }])) } }));
  // The Australian price is always a day newer, so its card always has its longest label ("latest session"). With both a day
  // old, the two were on one day or on two by the hour the test ran: it passed before 13:00 UTC and failed after.
  await page.route('**/api/ticker-lookup*', (route) => {
    const symbol = ((route.request().postDataJSON() as { symbol?: string } | null)?.symbol ?? new URL(route.request().url()).searchParams.get('symbol') ?? '').toUpperCase();
    return route.fulfill({ json: { valid: true, symbol, price: 140, currency: symbol.endsWith('.AX') ? 'AUD' : 'USD', changePercent: 0.7, asOf: new Date(Date.now() - (symbol.endsWith('.AX') ? 0 : 86_400_000)).toISOString() } });
  });
}

/** What moved your portfolio, by how many names are owned: more than the card has rows for in the last. */
export const MOVERS = [IN_US_DOLLARS, dated('someone with seven US shares', 'NVDA', 'MSFT', 'AMD', 'AAPL', 'GOOGL', 'AMZN', 'META')];

/** What moved your portfolio: as tall in the first drawing as with its figures, and no taller than they are. */
export async function movedCardHoldsStill(browser: Browser, reader: Reader, width: number) {
  const { page, start, close } = await openHome(browser, reader, width, 'solo', madeUpPrices);
  const card = page.locator('[data-home-widgets] [data-widget="moved"]');
  const rows = Math.min((JSON.parse((reader.kept as Record<string, string>)['lyra.portfolio.holdings']!) as unknown[]).length, 5);
  const height = async () => Math.round((await card.boundingBox())!.height);
  await expect(card.locator('[data-skeleton]').filter({ visible: true })).toHaveCount(rows);
  const first = await height();
  start();
  await started(page);
  await expect(card.getByRole('list', { name: 'What each holding added or took, in money' }).getByRole('listitem')).toHaveCount(rows);
  expect(await height(), 'as tall as it was in the first drawing').toBe(first);
  const blank = await card.locator('[data-moved-body]').evaluate((body) => body.getBoundingClientRect().bottom - Math.max(...[...body.querySelectorAll('li, p')].map((part) => part.getBoundingClientRect().bottom)));
  expect(blank, 'nothing blank under its last line').toBeLessThanOrEqual(1);
  await close();
}

/** Home's first card: nothing moves as its figures and its chart arrive, nor when another span is picked, and it fits. */
export async function portfolioCardHoldsStill(browser: Browser, reader: Reader, width: number) {
  // Both readers have a chart: US shares alone as they are, and US with Australian shares restated in Australian dollars.
  const both = reader !== IN_US_DOLLARS;
  const { page, start, close } = await openHome(browser, reader, width, 'solo', madeUpPrices);
  const card = page.locator('[data-home-portfolio]').filter({ visible: true });
  const total = card.locator('a[href="/portfolio"]');
  const top = async () => Math.round((await total.boundingBox())!.y + (await page.evaluate(() => scrollY)));
  const first = await top();
  start();
  await started(page);
  await expect(card.getByRole('list', { name: 'Lines in the chart' }).getByRole('listitem')).toHaveText([/^Your portfolio[+-]?\d+\.\d%$/, /^S&P 500[+-]?\d+\.\d%$/]);
  // No currency is chosen on this device, so the Australian share is in no total, and the row says so with its count.
  await expect(total).toContainText(both ? /\$[\d,]+In 1 of 2 holdings/ : /\$[\d,]+In 2 holdings/);
  if (both) await expect(card).toContainText('Your portfolio, latest session');
  await expectStill(page, reader);
  expect(await top(), 'the total is where it was in the first drawing').toBe(first);

  await expect(card.getByRole('radio')).toHaveCount(4);
  for (const span of ['1W', '1Y', 'Since bought', '1M']) {
    await card.getByRole('radio', { name: span, exact: true }).click();
    await expect(card.getByRole('img')).toHaveAttribute('aria-label', { '1W': /the week/, '1M': /the month/, '1Y': /the year/, 'Since bought': /since you bought/ }[span]!);
    expect(await top(), `the total under ${span}`).toBe(first);
  }
  const box = (await card.boundingBox())!;
  const fits = await card.evaluate((node) => {
    const edge = node.getBoundingClientRect();
    return {
      past: [...node.querySelectorAll('*')].filter((part) => part.getBoundingClientRect().right > edge.right + 0.5).map((part) => part.textContent),
      small: [...node.querySelectorAll('a, button, summary')].filter((part) => { const at = part.getBoundingClientRect(); return at.height < 44 || at.width < 44; }).map((part) => part.textContent),
    };
  });
  expect(fits, 'nothing runs off the card, and every press area is 44 or more').toEqual({ past: [], small: [] });
  expect(box.x + box.width, 'the card is on the screen').toBeLessThanOrEqual(width);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 'nothing scrolls sideways').toBeLessThanOrEqual(0);

  // Its pictures. Dark is the page with no data-theme, as the app itself switches.
  for (const theme of ['dark', 'light']) {
    await page.evaluate((name) => (name === 'light' ? document.documentElement.setAttribute('data-theme', name) : document.documentElement.removeAttribute('data-theme')), theme);
    await page.screenshot({ path: `import-shots/home-portfolio-card-${both ? 'chart-both-currencies' : 'chart'}-${browser.browserType().name()}-${width}-${theme}.png`, animations: 'disabled' });
  }
  await close();
}
