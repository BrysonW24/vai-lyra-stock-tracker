import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, expectNoCrash, stubTickerLookup, test } from '../e2e/support';
import { reader, signIn, type SampleUser } from './session';
import { smallTargets } from './tap-sizes';
import { BODY_FLOOR_PX, CONTROL_FLOOR_PX, measureMobile, TAP_FLOOR_PX, TEXT_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';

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
type Screen = { name: string; path: string; only?: string[]; open?: (page: Page) => Promise<void> };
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
  { name: 'home', path: '/' },
  { name: 'portfolio', path: '/portfolio' },
  { name: 'updates', path: '/updates' },
  // Only its bell differs between the two account states, so it is pictured once.
  { name: 'stock-page', path: '/tickers/NVDA', only: ['alerts-on'] },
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
/**
 * A broker file with two names held after a sale each, one sold out of, and one sold with no purchase shown. The
 * stand-in keeps no write, so the answer to Save is made up here, in the shape the route returns.
 */
const BROKER_FILE = [
  'Date,Reference,Type,Code,Quantity,Unit Price,Brokerage',
  '03/02/2025,N1,B,ZZA.AX,10,100,10', '04/05/2026,N2,S,ZZA.AX,-4,150,10',
  '03/02/2025,N3,B,ZZB.AX,10,100,10', '04/05/2026,N4,S,ZZB.AX,-4,150,10',
  '03/02/2025,N5,B,ZZC.AX,10,100,10', '04/05/2026,N6,S,ZZC.AX,-10,150,10',
  '04/05/2026,N7,S,ZZD.AX,-10,150,10',
].join('\n');
const importAnswers = (sales: { added: number; already: number; lost: string[] }) => async (page: Page) => {
  await stubTickerLookup(page);
  await page.route('**/api/holdings/actions', (route) => route.fulfill({ json: {
    actions: Object.fromEntries(['ZZA', 'ZZB', 'ZZC', 'ZZD'].map((code) => [`${code}.AX`, { splits: [], closes: {}, dividends: [], currency: null, readAt: '2026-12-01T00:00:00Z' }])),
  } }));
  await page.route('**/api/portfolio/import', (route) => route.fulfill({ json: { ok: true, held: [], failed: [], checkLevels: [], sales } }));
};
const chooseBrokerFile = async (page: Page) => {
  await page.getByRole('button', { name: 'Add holding' }).click();
  await page.getByRole('button', { name: 'Import from a broker' }).click();
  const card = page.locator('[data-card="import"]');
  await card.locator('input[type="file"]').setInputFiles({ name: 'trades.csv', mimeType: 'text/csv', buffer: Buffer.from(BROKER_FILE) });
  await expect(card.getByRole('button', { name: 'Save 2 names' })).toBeEnabled();
  return card;
};
const saveBrokerFile = (line: string) => async (page: Page) => {
  const card = await chooseBrokerFile(page);
  await card.getByRole('button', { name: 'Save 2 names' }).click();
  await expect(card.getByText('Saved 2 names.')).toBeVisible();
  await expect(card.getByText(line)).toBeVisible();
  await card.getByText('Saved 2 names.').evaluate((el) => el.scrollIntoView({ block: 'center' }));
};

/** A price level typed in Watchlist's add form, before it is saved. `held` is the line that says no alert will follow, or null. */
const typeALevel = (held: string | null) => async (page: Page) => {
  await page.locator('input[name="symbol"]').fill('NVDA');
  await page.locator('input[name="targetPrice"]').fill('150');
  await page.locator('input[name="targetPrice"]').blur();
  const line = page.locator('[data-level-held]');
  if (held) await expect(line).toContainText(held);
  else await expect(line).toHaveCount(0);
  await page.locator('input[name="targetPrice"]').evaluate((el) => el.scrollIntoView({ block: 'center' }));
};
const CARD_STATES: (Screen & { user: SampleUser; before?: (page: Page) => Promise<void> })[] = [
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
  { name: 'import-before-save', path: '/portfolio', user: reader('alerts-reader@example.test'), before: importAnswers({ added: 2, already: 0, lost: [] }), open: async (page) => { await chooseBrokerFile(page); } },
  {
    name: 'import-saved-sales', path: '/portfolio', user: reader('alerts-reader@example.test'), before: importAnswers({ added: 2, already: 0, lost: [] }),
    open: saveBrokerFile('Saved 2 sales from the file.'),
  },
  {
    name: 'import-sales-saved-before', path: '/portfolio', user: reader('alerts-reader@example.test'), before: importAnswers({ added: 0, already: 2, lost: [] }),
    open: saveBrokerFile('2 sales were already saved, so each is counted once.'),
  },
  {
    name: 'import-sales-not-saved', path: '/portfolio', user: reader('alerts-reader@example.test'), before: importAnswers({ added: 0, already: 0, lost: ['ZZA.AX', 'ZZB.AX'] }),
    open: saveBrokerFile('Your sales of ZZA.AX, ZZB.AX, ZZC.AX could not be saved.'),
  },
  { name: 'price-level-typed-alerts-on', path: '/watchlist', user: reader('alerts-reader@example.test'), open: typeALevel(null) },
  { name: 'price-level-typed-briefs-only', path: '/watchlist', user: reader('briefs-reader@example.test'), open: typeALevel('your account gets the daily reads only') },
  { name: 'price-level-typed-no-place', path: '/watchlist', user: reader('new-reader@example.test'), open: typeALevel('no place is connected') },
  { name: 'telegram-failed-send', path: '/telegram', user: reader('missed-reader@example.test') },
  { name: 'account-messages', path: '/account/messages', user: reader('missed-reader@example.test') },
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

/** This branch is for pictures of two pull requests alone, so only the screens they change are drawn. */
const WANTED = /^(alerts-sheet|watchlist|portfolio|home|price-level|import-)/;
function picture(folder: string, user: SampleUser, screen: Screen, before?: (page: Page) => Promise<void>) {
  if (!WANTED.test(screen.name)) return;
  for (const width of WIDTHS) {
    for (const theme of themesAt(width)) {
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
        expect(new URL(page.url()).pathname, `${screen.path} sent the signed-in reader somewhere else`).toBe(screen.path);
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
