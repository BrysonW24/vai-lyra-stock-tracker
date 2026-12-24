import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, expectNoCrash, test } from '../e2e/support';
// @ts-expect-error a plain Node module, shared with the stand-in server it describes
import { sessionFor } from './stand-in.mjs';

/**
 * Pictures of signed-in screens on made-up rows, for a person to set beside the mockups.
 *
 * Nothing here judges how a screen looks. A check fails only when a screen will not load: it answers with
 * an error, sends the reader away to sign in, or shows the crash page. Each picture is saved as
 * signed-in-pictures/<account state>/<screen>-<width>-<theme>.png and CI keeps the folder.
 */
type SampleUser = { id: string; email: string };
const ROWS = JSON.parse(readFileSync(join(__dirname, 'rows.json'), 'utf8')) as { users: SampleUser[] };
const reader = (email: string) => ROWS.users.find((user) => user.email === email)!;

/** The two account states the screens differ by. */
const STATES = [
  { name: 'alerts-on', user: reader('alerts-reader@example.test') },
  { name: 'briefs-only', user: reader('briefs-reader@example.test') },
];
const WIDTHS = [375, 1280];
const THEMES = ['light', 'dark'] as const;

/** A screen is an address and, for a sheet, the steps that open it. */
type Screen = { name: string; path: string; open?: (page: Page) => Promise<void> };
const SCREENS: Screen[] = [
  { name: 'account-notifications', path: '/account/notifications' },
  { name: 'account-messages', path: '/account/messages' },
  { name: 'telegram', path: '/telegram' },
  { name: 'home', path: '/' },
  { name: 'portfolio', path: '/portfolio' },
];

/** The cookie the app reads its session from. Its name comes from the stand-in's address (127.0.0.1). */
async function signIn(page: Page, user: SampleUser) {
  const value = `base64-${Buffer.from(JSON.stringify(sessionFor(user))).toString('base64url')}`;
  await page.context().addCookies([{ name: 'sb-127-auth-token', value, domain: 'localhost', path: '/' }]);
}

for (const state of STATES) {
  for (const screen of SCREENS) {
    for (const width of WIDTHS) {
      for (const theme of THEMES) {
        test(`${state.name}: ${screen.name} at ${width} in ${theme}`, async ({ page }) => {
          await page.setViewportSize({ width, height: width < 700 ? 812 : 900 });
          await page.addInitScript((chosen) => window.localStorage.setItem('lyra-theme', chosen), theme);
          await signIn(page, state.user);

          const response = await page.goto(screen.path);
          expect(response?.status(), `${screen.path} answered with an error`).toBeLessThan(400);
          expect(new URL(page.url()).pathname, `${screen.path} sent the signed-in reader somewhere else`).toBe(screen.path);
          // Let the screen's own reads settle. A screen that keeps polling is pictured as it stands.
          await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined);
          await expectNoCrash(page);
          await screen.open?.(page);

          await page.screenshot({ path: `signed-in-pictures/${state.name}/${screen.name}-${width}-${theme}.png`, fullPage: true });
        });
      }
    }
  }
}
