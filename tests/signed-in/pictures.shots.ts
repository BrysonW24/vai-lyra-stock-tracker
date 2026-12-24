import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, expectNoCrash, test } from '../e2e/support';

/**
 * Pictures of signed-in screens on made-up rows, for a person to set beside the mockups.
 *
 * Nothing here judges how a screen looks. A check fails only when a screen will not load: it answers with
 * an error, sends the reader away to sign in, shows the crash page, or a sheet will not open. CI keeps the folder:
 *   signed-in-pictures/<account state>/<screen>-<width>-<theme>.png        the screen as it first shows
 *   signed-in-pictures/<account state>/<screen>-<width>-<theme>-full.png   its whole length
 *   signed-in-pictures/tap-sizes/<account state>-<screen>-<width>.txt      anything tappable under 44px, as a list
 * The tap-size list is a report for a person to read. It fails nothing.
 */
type SampleUser = { id: string; email: string };
const ROWS = JSON.parse(readFileSync(join(__dirname, 'rows.json'), 'utf8')) as { users: SampleUser[] };
const reader = (email: string) => ROWS.users.find((user) => user.email === email)!;

/** The two account states every screen is pictured in. */
const STATES = [
  { name: 'alerts-on', user: reader('alerts-reader@example.test') },
  { name: 'briefs-only', user: reader('briefs-reader@example.test') },
];
const WIDTHS = [375, 1280];
const THEMES = ['light', 'dark'] as const;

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
      await page.getByRole('button', { name: /Alerts on for \d+ of \d+|Connect alerts|Alerts paused|Choose your alerts/ }).first().click();
      await expect(dialog(page, 'Watchlist alerts')).toBeVisible();
    },
  },
  { name: 'home', path: '/' },
  { name: 'portfolio', path: '/portfolio' },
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
  { name: 'telegram-failed-send', path: '/telegram', user: reader('missed-reader@example.test') },
  { name: 'account-messages', path: '/account/messages', user: reader('missed-reader@example.test') },
];

/**
 * The made-up session, in the shape the stand-in reads it back (tests/signed-in/stand-in.mjs, tokenFor and
 * sessionFor): a token of three parts that nothing can verify, naming the sample reader.
 */
function sessionFor(user: SampleUser) {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access_token = `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: user.id, role: 'authenticated', aud: 'authenticated', exp: 4102444800 })}.sample`;
  return { access_token, token_type: 'bearer', expires_in: 31536000, expires_at: 4102444800, refresh_token: `refresh-${user.id}`, user };
}

/** The cookie the app reads its session from. Its name comes from the stand-in's address (127.0.0.1). */
async function signIn(page: Page, user: SampleUser) {
  const value = `base64-${Buffer.from(JSON.stringify(sessionFor(user))).toString('base64url')}`;
  await page.context().addCookies([{ name: 'sb-127-auth-token', value, domain: 'localhost', path: '/' }]);
}

/**
 * Everything a finger can press on the screen as it stands, smaller than 44px either way. Written to a file
 * for a person to read: a link inside a sentence is listed too, and is theirs to judge.
 */
async function listSmallTargets(page: Page, name: string) {
  const small = await page.evaluate(() => {
    const found: string[] = [];
    for (const element of document.querySelectorAll<HTMLElement>('a[href], button, input, select, textarea, summary, [role="button"], [role="switch"], [role="tab"], [role="link"], [role="checkbox"], [role="radio"]')) {
      const box = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);
      if (box.width === 0 || box.height === 0 || style.visibility === 'hidden' || style.display === 'none' || element.closest('[inert], [aria-hidden="true"]')) continue;
      if (box.width >= 44 && box.height >= 44) continue;
      const label = (element.getAttribute('aria-label') || element.innerText || element.getAttribute('title') || element.tagName).trim().replace(/\s+/g, ' ').slice(0, 60);
      found.push(`${Math.round(box.width)} x ${Math.round(box.height)}  ${element.tagName.toLowerCase()}  ${label}`);
    }
    return found;
  });
  mkdirSync('signed-in-pictures/tap-sizes', { recursive: true });
  writeFileSync(`signed-in-pictures/tap-sizes/${name}.txt`, small.length ? `${small.join('\n')}\n` : 'Nothing tappable is under 44px.\n');
}

function picture(folder: string, user: SampleUser, screen: Screen, before?: (page: Page) => Promise<void>) {
  for (const width of WIDTHS) {
    for (const theme of THEMES) {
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
        await screen.open?.(page);

        const file = `signed-in-pictures/${folder}/${screen.name}-${width}-${theme}`;
        await page.screenshot({ path: `${file}.png` });
        if (theme === 'light') await listSmallTargets(page, `${folder}-${screen.name}-${width}`);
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
