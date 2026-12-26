import { DID_IT_PAY_STATES } from './did-it-pay-states';
import { DRAWN, FEW, LOST, serveFlags } from './flags-sample';
import { TWIN_STATES } from './twin-states';
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { ASK_CARD_STATES } from './ask-card-states';
import { expect, expectNoCrash, test } from '../e2e/support';
import { AI_LOGO_STATES } from './ai-logo-states';
import { ALERT_CHART_STATES } from './alert-chart-states';
import { FALL_STATES } from './fall-states';
import { INDEX_OR_STOCKS_STATES } from './index-or-stocks-states';
import { LEARN_ACCOUNT_STATES } from './learn-account-states';
import { LEGAL_STATES } from './legal-states';
import { LESSON_ORDERS_STATES } from './lesson-orders-states';
import { LESSONS_LIST_STATES } from './lessons-list-states';
import { LINE_STATES } from './line-states';
import { RETURN_STATES } from './return-states';
import { MODEL_LAB_STATES } from './model-lab-states';
import { MOOD_STATES } from './mood-states';
import { RULES_STATES } from './rules-states';
import { SPAN_STATES } from './span-states';
import { TILE_STATES } from './tile-states';
import { reader, signIn, type SampleUser } from './session';
import { HOW_IT_WORKS_STATES } from './how-it-works-states';
import { smallTargets } from './tap-sizes';
import { PRACTICE_STATES } from './practice-states';
import { BODY_FLOOR_PX, CONTROL_FLOOR_PX, measureMobile, TAP_FLOOR_PX, TEXT_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { VERDICT_STATES } from './verdict-states';

/**
 * Pictures of signed-in screens on made-up rows, for a person to set beside the mockups.
 *
 * Nothing here judges how a screen looks. A check fails only when a screen will not load: it answers with
 * an error, sends the reader away to sign in, shows the crash page, or a sheet will not open. CI keeps the folder:
 *   signed-in-pictures/<account state>/<screen>-<width>-<theme>.png        the screen as it first shows
 *   signed-in-pictures/<account state>/<screen>-<width>-<theme>-full.png   its whole length
 *   signed-in-pictures/tap-sizes/<account state>-<screen>-<width>.txt      anything pressable under the floor, as a list:
 *                                                                          44px as a touch phone, 24px with a mouse
 *                                                                          at 1280
 *   signed-in-pictures/sideways/<account state>-<screen>-<width>.txt       made only when the page scrolls sideways:
 *                                                                          how far, and what sticks out
 * Safari's engine (the project `iphone`) keeps the same folders under signed-in-pictures/safari, phone widths only.
 * The two lists are reports for a person to read. They fail nothing.
 */

/** The two account states every screen is pictured in. */
const STATES = [
  { name: 'alerts-on', user: reader('alerts-reader@example.test') },
  { name: 'briefs-only', user: reader('briefs-reader@example.test') },
];
/** The three phone widths the founder has every screen checked at, and a laptop. */
const WIDTHS = [320, 375, 430, 1280];
/** Dark changes colours and not layout, so the narrowest and widest phones are pictured in light alone. */
const themesAt = (width: number) => (width === 320 || width === 430 ? (['light'] as const) : (['light', 'dark'] as const));
const safari = (page: Page) => page.context().browser()?.browserType().name() === 'webkit';
/** Where this engine's pictures go. */
const folderFor = (page: Page) => (safari(page) ? 'signed-in-pictures/safari' : 'signed-in-pictures');

const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });

/** A screen is an address and, for a sheet or a card state, the steps that reach it. `only` names the account states it exists in. */
type Screen = { name: string; path: string; only?: string[]; /** Dark at every width, for a picture taken to judge colours in a small space. */ darkToo?: boolean; /** Dark at 320 as well, the narrowest phone, where a faint colour or a lost edge shows first. */ darkAt320?: boolean; open?: (page: Page) => Promise<void> };
const SCREENS: Screen[] = [
  { name: 'account-notifications', path: '/account/notifications' },
  {
    // A Briefs only account has no Voice row, so this sheet is pictured with alerts on.
    name: 'account-notifications-voice-sheet', path: '/account/notifications', only: ['alerts-on'],
    open: async (page) => {
      await page.getByRole('button', { name: /^Voice/ }).click();
      await expect(dialog(page, 'Voice')).toBeVisible();
    },
  },
  { name: 'account-messages', path: '/account/messages' },
  {
    name: 'practice-trade-form', path: '/paper-bot?symbol=NVDA', only: ['alerts-on'], darkToo: true,
    open: async (page) => { await expect(page.getByRole('heading', { level: 1, name: 'Practice trade' })).toBeVisible(); },
  },
  { name: 'telegram-connected', path: '/telegram' },
  {
    name: 'alerts-sheet-one-name', path: '/watchlist',
    open: async (page) => {
      await page.getByRole('button', { name: 'Alerts for NVDA' }).first().click();
      await expect(dialog(page, /Alert me about/)).toBeVisible();
    },
  },
  {
    name: 'alerts-sheet-list', path: '/watchlist',
    open: async (page) => {
      await page.getByRole('button', { name: /Alerts on for \d+ of \d+|Connect alerts|Alerts paused|Briefs only|Choose your alerts/ }).first().click();
      await expect(dialog(page, /^Alerts$/)).toBeVisible();
    },
  },
  { name: 'watchlist', path: '/watchlist' },
  {
    // A watched name opened, then its More row: one main button, with Edit level and Remove one tap down.
    name: 'watchlist-name-opened', path: '/watchlist',
    open: async (page) => {
      await page.getByRole('button', { name: /^(NVDA details|Show .* for NVDA)$/ }).first().click();
      const more = page.locator('[data-row-more] summary:visible');
      // A name with no row of its own to edit has no More row: then the picture is of the opened name alone.
      if (await more.count()) await more.first().click();
    },
  },
  { name: 'home', path: '/', darkAt320: true },
  // Home's card with made-up names, a contract and insider purchases: on Home itself they depend on the day.
  { name: 'ones-to-watch', path: '/visual-library/ones-to-watch', only: ['alerts-on'] },
  // The loop on one page, every state, with made-up companies: on the real page they depend on the reader and the day.
  { name: 'test-an-idea', path: '/visual-library/test-an-idea', only: ['alerts-on'] },
  // A goal message and what became of its idea, from made-up ones: drawn in full, words only, and a day with no company.
  { name: 'goal-message', path: '/visual-library/goal-message', only: ['alerts-on'] },
  { name: 'portfolio', path: '/portfolio', darkAt320: true },
  { name: 'updates', path: '/updates' },
  // Only its bell differs between the two account states, so it is pictured once.
  { name: 'stock-page', path: '/tickers/NVDA', only: ['alerts-on'], darkAt320: true },
  {
    // One reader has kept four pretend trades, the other none.
    name: 'track-record-pretend-trades', path: '/track-record',
    open: async (page) => {
      // The row takes the tap. On a touch phone its press area lies over the name, which Playwright reads as covered.
      await page.locator('summary').filter({ hasText: 'Your pretend trades' }).click();
      await expect(page.getByText(/^(Against the .+, same days|No pretend trades yet)$/)).toBeVisible();
    },
  },
];

/**
 * The Telegram card's other states, each with the reader whose rows produce it. Connecting needs the app's bot,
 * which a picture run has not got, so the one call that asks for a link is answered here with a made-up link.
 */
const pairing = (lastsMs: number) => async (page: Page) => {
  await page.route('**/api/notifications/telegram/pair', (route) =>
    route.fulfill({ json: { ok: true, url: 'https://t.me/sample_lyra_bot?start=sample-token', expiresAt: new Date(Date.now() + lastsMs).toISOString() } }));
  await page.addInitScript(() => { window.open = () => null; });
};
/** The road is drawn from a library's own file, read by the build under test. When that is down the card says so, which is a screen too. */
const ROAD_OR_FAILED = /^(Would have reached |Where those stretches ended$|The market history did not load)/;
const toTheGoal = async (page: Page) => {
  await page.getByRole('radio', { name: /^To 20\d\d$/ }).click();
  await expect(page.getByText(ROAD_OR_FAILED).first()).toBeVisible({ timeout: 30_000 });
};
const CARD_STATES: (Screen & { user: SampleUser; before?: (page: Page) => Promise<void> })[] = [
  // Ask, opened from Ones to watch.
  ...ASK_CARD_STATES,
  { name: 'telegram-not-connected', path: '/telegram', user: reader('new-reader@example.test') },
  {
    name: 'telegram-link-waiting', path: '/telegram', user: reader('new-reader@example.test'), before: pairing(600_000),
    open: async (page) => {
      await page.getByRole('button', { name: 'Connect Telegram' }).click();
      await expect(page.getByText('Finish in Telegram')).toBeVisible();
    },
  },
  {
    name: 'telegram-link-ran-out', path: '/telegram', user: reader('new-reader@example.test'), before: pairing(2_000),
    open: async (page) => {
      await page.getByRole('button', { name: 'Connect Telegram' }).click();
      await expect(page.getByText('That 10-minute link has run out.')).toBeVisible({ timeout: 30_000 });
    },
  },
  {
    // The one reader with a scanned stock and a practice account, so the plan has a size and the sheet a price.
    name: 'pretend-trade-sheet', path: '/plan', user: reader('trying-reader@example.test'),
    open: async (page) => {
      await page.getByRole('button', { name: 'Try it with pretend money' }).click();
      await expect(dialog(page, 'Try it with pretend money').getByText('Practice cash left')).toBeVisible({ timeout: 45_000 });
    },
  },
  // The approve step of a practice trade, with a stop and without. The draft needs a model, which a picture run has not got, so its answer is made up here.
  ...[90, null].map((stop) => ({
    name: `practice-trade-approve${stop ? '' : '-no-stop'}`, path: '/paper-bot?symbol=NVDA', user: reader('trying-reader@example.test'), darkToo: true,
    before: async (page: Page) => {
      await page.route('**/api/trading/paper-bot', (route) => route.fulfill({ json: {
        ok: true, status: 'proposed', token: 'sample', requiresApproval: true,
        verdict: { readiness: 'paper_trade_eligible', reasons: ['Sample reading.'], citations: [] },
        intent: { id: 'sample', symbol: 'NVDA', side: 'buy', quantity: 10, notionalValue: 1000, status: 'pending_approval' },
        report: { passed: true, requiresApproval: true, blocking: [], warnings: [] },
        costs: { simulatedFee: 3, currencyCost: 5, currency: 'USD' },
        each: { price: 100, currency: 'USD' },
        price: { sessions: [{ market: 'US', open: false, day: '2026-12-24' }] },
        evidence: {
          reasons: [{ fact: 'Volume 2.1 times its 20-day average', from: "Lyra's scan, Thu 24 Dec" }],
          count: { fact: '61 of 119 strong setups rose above costs in 20 trading days', from: 'Track Record, every past strong setup to Tue 24 Nov' },
          risk: { fact: 'Its biggest fall in the past year was 23%, July to October.', from: 'US$96.40 on 14 July to US$74.20 on 9 Oct (Yahoo).' },
        },
        ...(stop ? { ifWrong: { stopPrice: stop, perShare: 10, loss: 100, currency: 'USD' } } : {}),
        accountShare: { percent: 6.3, limit: 15 },
      } }));
    },
    open: async (page: Page) => {
      await page.getByRole('button', { name: 'Review practice trade' }).click();
      await expect(page.getByRole('button', { name: 'Approve practice fill' })).toBeVisible();
      await page.getByRole('region', { name: 'Practice trade checks' }).evaluate((el) => el.scrollIntoView({ block: 'start' }));
    },
  })),
  // The same order, stopped by the risk check. Its answer is made up here too.
  {
    name: 'practice-trade-stopped', path: '/paper-bot?symbol=NVDA', user: reader('trying-reader@example.test'), darkToo: true,
    before: async (page: Page) => {
      await page.route('**/api/trading/paper-bot', (route) => route.fulfill({ json: {
        ok: true, status: 'blocked_by_risk',
        verdict: { readiness: 'paper_trade_eligible', reasons: ['Sample reading.'], citations: [] },
        intent: { id: 'sample', symbol: 'NVDA', side: 'buy', quantity: 200, notionalValue: 20000, status: 'blocked' },
        report: { passed: false, requiresApproval: false, blocking: [{ id: 'practice_cash', label: 'More than your practice cash', detail: 'It costs US$20,008 with the fee and currency cost, and you have US$9,000.', passed: false, severity: 'blocking' }], warnings: [] },
        each: { price: 100, currency: 'USD' },
        price: { sessions: [{ market: 'US', open: false, day: '2026-12-24' }] },
        ifWrong: { stopPrice: 90, perShare: 10, loss: 2000, currency: 'USD' },
      } }));
    },
    open: async (page: Page) => {
      await page.getByRole('button', { name: 'Review practice trade' }).click();
      await expect(page.getByText('Risk check stopped it.')).toBeVisible();
    },
  },
  {
    // A target one cent over the buy, so costs use up the gain and red sits on both sides of the buy: can its dot still be told apart?
    name: 'plan-loss-at-target', path: '/plan', user: reader('trying-reader@example.test'), darkToo: true,
    open: async (page) => {
      const buyAt = page.getByLabel('Price you would buy at');
      await expect(buyAt).toHaveValue(/\d/, { timeout: 45_000 });
      const price = Number(await buyAt.inputValue());
      await page.getByLabel('Get out at (stop)').fill((price * 0.95).toFixed(2));
      await page.getByLabel('Hope to sell at').fill((price + 0.01).toFixed(2));
      const line = page.getByRole('region', { name: 'Plan figures' });
      await expect(line.locator('[data-plan-key="gain"]')).toHaveText(/^-.+ at the target$/);
      await line.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    },
  },
  {
    // A share over US$1,000 in a six-figure account: the longest figures the plan's line and its rows hold.
    name: 'plan-dear-share', path: '/plan', user: reader('trying-reader@example.test'),
    open: async (page) => {
      const buyAt = page.getByLabel('Price you would buy at');
      await expect(buyAt).toHaveValue(/\d/, { timeout: 45_000 });
      await page.getByRole('button', { name: /^Your limits/ }).click();
      await dialog(page, 'Your limits').getByLabel('Account size').fill('250000');
      await page.keyboard.press('Escape');
      await expect(dialog(page, 'Your limits')).toBeHidden();
      await buyAt.fill('1234.50');
      await page.getByLabel('Get out at (stop)').fill('1150.25');
      await page.getByLabel('Hope to sell at').fill('1420.75');
      const line = page.getByRole('region', { name: 'Plan figures' });
      await expect(line.getByText(/1,234\.50/).first()).toBeVisible();
      await line.evaluate((el) => el.scrollIntoView({ block: 'center' }));
    },
  },
  // The goal's three readers: set today, behind its path, ahead of it. A reader with no goal is in every Home above.
  { name: 'home-goal', path: '/?goal=1', user: reader('goal-set-reader@example.test'), open: toTheGoal },
  { name: 'home-goal', path: '/?goal=1', user: reader('goal-behind-reader@example.test'), open: toTheGoal },
  { name: 'home-goal', path: '/?goal=1', user: reader('goal-ahead-reader@example.test'), open: toTheGoal },
  { name: 'goal', path: '/goal', user: reader('goal-behind-reader@example.test'), open: async (page) => { await expect(page.getByText(ROAD_OR_FAILED).first()).toBeAttached({ timeout: 30_000 }); } },
  { name: 'goal-set', path: '/goal/set', user: reader('goal-behind-reader@example.test') },
  // The same screens for a goal of US$900,000: its marks are the widest the charts' scale has to hold.
  { name: 'home-goal', path: '/?goal=1', user: reader('goal-dollars-reader@example.test'), open: toTheGoal },
  { name: 'goal', path: '/goal', user: reader('goal-dollars-reader@example.test'), open: async (page) => { await expect(page.getByText(ROAD_OR_FAILED).first()).toBeAttached({ timeout: 30_000 }); } },
  { name: 'goal-set', path: '/goal/set', user: reader('goal-dollars-reader@example.test') },
  {
    name: 'goal-made-up', path: '/goal?view=made-up', user: reader('goal-dollars-reader@example.test'),
    open: async (page) => { await expect(page.locator('[data-made-up-fan]').or(page.locator('[data-road-failed]'))).toBeVisible({ timeout: 30_000 }); },
  },
  // Your goal in six pictures, from the same reader's goal: the cards led by columns and lines, then the two limits.
  { name: 'goal-pictures-growth', path: '/goal/pictures?card=1', user: reader('goal-behind-reader@example.test') },
  { name: 'goal-pictures-adding', path: '/goal/pictures?card=2', user: reader('goal-behind-reader@example.test') },
  { name: 'goal-pictures-fees', path: '/goal/pictures?card=3', user: reader('goal-behind-reader@example.test') },
  { name: 'goal-pictures-spread', path: '/goal/pictures?card=4', user: reader('goal-behind-reader@example.test') },
  { name: 'goal-pictures-long-run', path: '/goal/pictures?card=6', user: reader('goal-behind-reader@example.test') },
  { name: 'goal-pictures-one-share', path: '/goal/pictures?limit=one-share', user: reader('goal-behind-reader@example.test') },
  { name: 'goal-pictures-fall', path: '/goal/pictures?limit=fall', user: reader('goal-behind-reader@example.test') },
  { name: 'telegram-failed-send', path: '/telegram', user: reader('missed-reader@example.test') },
  // Did stronger flags pay, from made-up flags: the chart, a bar pressed, how sure it is, and a band too small to draw.
  ...VERDICT_STATES,
  { name: 'stronger-flags', path: '/track-record', user: reader('missed-reader@example.test'), before: (page) => serveFlags(page, DRAWN) },
  {
    name: 'stronger-flags-band', path: '/track-record', user: reader('missed-reader@example.test'), before: (page) => serveFlags(page, DRAWN),
    open: async (page) => {
      await page.getByRole('button', { name: /^90 and over/ }).click();
      await expect(dialog(page, 'Scored 90 and over, after 20 days').getByText('92 more')).toBeVisible();
    },
  },
  {
    name: 'stronger-flags-how-sure', path: '/track-record', user: reader('missed-reader@example.test'), before: (page) => serveFlags(page, DRAWN),
    open: async (page) => {
      // The row itself, as the pretend trades row above: in Safari's engine it takes the press for its words.
      await page.locator('summary').filter({ hasText: 'How sure is this?' }).click();
      // The list, not its words: the closed row's small line says the same.
      await expect(page.getByRole('list', { name: 'The likely range for each count' })).toBeVisible();
    },
  },
  { name: 'stronger-flags-few', path: '/track-record', user: reader('missed-reader@example.test'), before: (page) => serveFlags(page, FEW) },
  {
    name: 'stronger-flags-lost', path: '/track-record', user: reader('missed-reader@example.test'), before: (page) => serveFlags(page, LOST, { falling: true }),
    open: async (page) => expect(page.getByText(/but still lost \d+\.\d% on average/)).toBeVisible(),
  },
  {
    name: 'stronger-flags-band-waiting', path: '/track-record', user: reader('missed-reader@example.test'), before: (page) => serveFlags(page, DRAWN, { band: 'waits' }),
    open: async (page) => {
      await page.getByRole('button', { name: /^90 and over/ }).click();
      await expect(dialog(page, 'Scored 90 and over, after 20 days').getByText('Loading the flags...')).toBeVisible();
    },
  },
  {
    name: 'stronger-flags-band-failed', path: '/track-record', user: reader('missed-reader@example.test'), before: (page) => serveFlags(page, DRAWN, { band: 'fails' }),
    open: async (page) => {
      await page.getByRole('button', { name: /^90 and over/ }).click();
      await expect(dialog(page, 'Scored 90 and over, after 20 days').getByText('These flags did not load.')).toBeVisible();
    },
  },
  {
    name: 'track-record-failed', path: '/track-record', user: reader('missed-reader@example.test'), before: (page) => serveFlags(page, DRAWN, { page: 'fails-then-waits' }),
    open: async (page) => expect(page.getByText('Could not load the track record.')).toBeVisible(),
  },
  {
    // Its first read fails and the second never ends, so the wait is pictured without holding up the page's first load.
    name: 'track-record-waiting', path: '/track-record', user: reader('missed-reader@example.test'), before: (page) => serveFlags(page, DRAWN, { page: 'fails-then-waits' }),
    open: async (page) => {
      await page.getByRole('button', { name: 'Try again' }).click();
      await expect(page.getByText('Measuring the record...')).toBeVisible();
    },
  },
  ...TWIN_STATES,
  { name: 'account-messages', path: '/account/messages', user: reader('missed-reader@example.test') },
  // How Lyra works, closed and opened.
  ...HOW_IT_WORKS_STATES,
  // Who answers and whose key it is, each company with its mark.
  ...AI_LOGO_STATES,
  // How far down from the top, on Portfolio and the stock page.
  ...FALL_STATES,
  // The alerts sheet's chart: where the next alert fires, and prices that did not load.
  ...ALERT_CHART_STATES,
  { name: 'all-six-measures', path: '/transparency/measures', user: reader('alerts-reader@example.test'), darkToo: true },
  {
    // Each recorded commodity's closes, from made-up ones (theme-rows.mjs). The tab is not the one Charts opens on.
    name: 'charts-commodities', path: '/charts', user: reader('alerts-reader@example.test'),
    open: async (page) => {
      await page.getByRole('group', { name: 'Charts' }).getByRole('button', { name: 'Commodities', exact: true }).click();
      await expect(page.locator('main').getByText('US$4,', { exact: false }).first()).toBeVisible();
    },
  },
  // Privacy, Terms and Disclaimer, folded and with a section opened.
  ...LEGAL_STATES,
  // The marks on your line and the list under it.
  ...LINE_STATES,
  // The one return on Portfolio, held and sold shares together.
  ...RETURN_STATES,
  // Index fund or stocks, every state, from a visitor's own made-up book.
  ...INDEX_OR_STOCKS_STATES,
  // The Model Lab, from the question to a finished run.
  ...MODEL_LAB_STATES,
  // Strategy rules, closed and open.
  ...RULES_STATES,
  // A small chart for each holding.
  ...TILE_STATES,
  // Learn, Account, Support and Live trading as each page opens.
  ...LEARN_ACCOUNT_STATES,
  ...LESSON_ORDERS_STATES,
  // Every lesson as a tile led by its picture.
  ...LESSONS_LIST_STATES,
  ...SPAN_STATES,
  // One pretend trade as its own page: it paid, it did not, sold early, and no result yet.
  ...DID_IT_PAY_STATES,
  // Market mood: the page, each state it has, Home's row and the World board's card.
  ...MOOD_STATES,
  // A past setup on Practice, before and after a choice.
  ...PRACTICE_STATES,
];

/** A finger needs 44px. */
const FINGER_FLOOR = 44;
/**
 * A mouse needs less, and at laptop width the app keeps its controls compact on purpose (header-touch-490.e2e.ts
 * holds it to that). 24px is the smallest target WCAG 2.2 allows any pointer (2.5.8), so that is the floor there:
 * against 44 every laptop list carried the same by-design lines, which hid anything truly small.
 */
const MOUSE_FLOOR = 24;

/**
 * The tap-size list for one screen (see tap-sizes.ts). At phone width it is measured as a touch phone: the app
 * gives many controls their 44px floor only where the pointer is a finger, so a mouse-sized reading lists
 * controls that are fine on a phone. Chromium is given a finger for the measuring only, so its pictures are
 * unchanged. The Safari project is a touch phone already.
 */
async function listSmallTargets(page: Page, name: string, width: number) {
  const phone = width < 700;
  const floor = phone ? FINGER_FLOOR : MOUSE_FLOOR;
  const chromium = page.context().browser()?.browserType().name() === 'chromium';
  const touch = phone && chromium ? await page.context().newCDPSession(page) : null;
  await touch?.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  const finger = await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches);
  const small = await page.evaluate(smallTargets, floor);
  await touch?.send('Emulation.setTouchEmulationEnabled', { enabled: false });
  await touch?.detach();
  const folder = `${folderFor(page)}/tap-sizes`;
  mkdirSync(folder, { recursive: true });
  const how = finger ? 'as a touch phone' : 'with a mouse';
  writeFileSync(`${folder}/${name}.txt`, small.length ? `${small.join('\n')}\n` : `Nothing pressable is under ${floor}px, measured ${how}.\n`);
}

/** How far the page itself scrolls sideways, by the measure every other phone check uses. A row made to scroll inside its own box does not count. */
async function listSideways(page: Page, name: string) {
  const { overflow, wide } = await page.evaluate(measureMobile, { textFloor: TEXT_FLOOR_PX, tapFloor: TAP_FLOOR_PX, controlFloor: CONTROL_FLOOR_PX, bodyFloor: BODY_FLOOR_PX });
  if (overflow <= 0) return;
  const folder = `${folderFor(page)}/sideways`;
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${folder}/${name}.txt`, `${name} scrolls sideways by ${overflow}px. Past the edge: ${wide.join(' | ') || 'nothing that shows'}\n`);
}

/** A page with nothing on it answers 200 and shows no crash words, so it is asked for its own words. The frame round it does not count. */
async function expectAScreen(page: Page, wait = 10_000) {
  await expect.poll(async () => (await page.locator('main').first().innerText({ timeout: 1_000 }).catch(() => '')).trim().length, { message: 'the page has no words of its own', timeout: wait }).toBeGreaterThan(40);
}

test('a blank page is not passed as a picture of a screen', async ({ page }) => {
  await page.setContent('<header>Lyra Home Watchlist Portfolio Updates Ask Explore</header><main></main>');
  await expect(expectAScreen(page, 1_000)).rejects.toThrow('the page has no words of its own');
  await page.setContent('<main><h1>Watchlist</h1><p>No names yet. Add one and Lyra tells you when it sets up.</p></main>');
  await expectAScreen(page, 1_000);
});

function picture(folder: string, user: SampleUser, screen: Screen, before?: (page: Page) => Promise<void>) {
  for (const width of WIDTHS) {
    for (const theme of screen.darkToo || (screen.darkAt320 && width === 320) ? (['light', 'dark'] as const) : themesAt(width)) {
      test(`${folder}: ${screen.name} at ${width} in ${theme}`, async ({ page }) => {
        const height = width < 700 ? 812 : 900;
        await page.setViewportSize({ width, height });
        await page.addInitScript((chosen) => {
          window.localStorage.setItem('lyra-theme', chosen);
          // The first-visit tour would cover Home. It has its own tests; these pictures are of the screen under it.
          window.localStorage.setItem('lyra.tourSeen', 'true');
        }, theme);
        await signIn(page, user);
        await before?.(page);

        const response = await page.goto(screen.path);
        expect(response?.status(), `${screen.path} answered with an error`).toBeLessThan(400);
        expect(new URL(page.url()).pathname, `${screen.path} sent the signed-in reader somewhere else`).toBe(screen.path.split('?')[0]);
        // Let the screen's own reads settle. A screen that keeps polling is pictured as it stands.
        await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined);
        await expectNoCrash(page);
        // An iPhone lays its scroll bars over the page. Safari's engine on Linux draws ours instead, as bars that cover the edge.
        if (safari(page)) await page.addStyleTag({ content: '::-webkit-scrollbar { display: none; }' });
        await screen.open?.(page);
        await expectAScreen(page);

        const file = `${folderFor(page)}/${folder}/${screen.name}-${width}-${theme}`;
        await page.screenshot({ path: `${file}.png` });
        if (theme === 'light') {
          await listSmallTargets(page, `${folder}-${screen.name}-${width}`, width);
          await listSideways(page, `${folder}-${screen.name}-${width}`);
        }
        // The whole length. The window is made as tall as the page first, so a bar fixed to the bottom of the
        // screen is drawn at the bottom of the picture and not across the middle of it.
        const length = await page.evaluate(() => document.documentElement.scrollHeight);
        if (length > height) await page.setViewportSize({ width, height: length });
        await page.screenshot({ path: `${file}-full.png`, fullPage: true });
      });
    }
  }
}

for (const state of STATES) {
  for (const screen of SCREENS) {
    if (!screen.only || screen.only.includes(state.name)) picture(state.name, state.user, screen);
  }
}
// One folder per card state's reader: new-reader has no Telegram yet, missed-reader's newest message failed.
for (const { user, before, ...screen } of CARD_STATES) picture(user.email.split('@')[0], user, screen, before);
