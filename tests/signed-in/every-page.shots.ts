import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { appRoutes, DYNAMIC } from '../e2e/routes';
import { expect, expectNoCrash, test } from '../e2e/support';
import { SENDS_ON } from '../walk/rules';
import { DID_IT_PAY_STATES } from './did-it-pay-states';
import { INDEX_OR_STOCKS_STATES } from './index-or-stocks-states';
import { reader, signIn, type SampleUser } from './session';

/**
 * Every page of the app as it opens for a signed-in reader, in both colours, for a person to look through. The pages
 * are read from src/app, so a new one is pictured the day it lands. The other files here picture a screen's states.
 *   signed-in-pictures/every-page/<engine>/<page>-<width>-<theme>.png   the whole page, down to LONGEST
 *   signed-in-pictures/sideways/every-page-<engine>-<page>-<width>.txt  made only when the page scrolls sideways
 * It fails only when a page will not open. Each page is opened once a colour and stepped through the widths, because
 * opening it again for each one would take longer than the jobs have. Which job takes which half: playwright.signed-in.config.ts.
 */
const PHONES = [320, 375, 430];
/** The change log runs to hundreds of entries. Past this a picture shows only more of the same list. */
const LONGEST = 12_000;

/** Pages that only send everybody on to another page have no screen of their own. */
const PAGES = appRoutes().filter((route) => !Object.hasOwn(SENDS_ON['look around'], route)).sort();

/** The reader with a whole made-up scan and ten holdings opens every page but these, which have more to show for another. */
const MOST = reader('charts-reader@example.test');
const alerts = { user: reader('alerts-reader@example.test') };
const goal = { user: reader('goal-behind-reader@example.test') };
const OTHERS: Record<string, { user: SampleUser; before?: (page: Page) => Promise<void> }> = {
  '/account/messages': alerts, '/account/notifications': alerts, '/account/schedule': alerts, '/paper-bot': alerts, '/telegram': alerts,
  '/track-record': alerts, '/updates': alerts, '/updates/read': alerts, '/watchlist': alerts,
  '/goal': goal, '/goal/message': goal, '/goal/pictures': goal, '/goal/set': goal, '/goal/why': goal,
  '/education/practice': { user: reader('missed-reader@example.test') },
  // Setup sends a reader who has finished it home.
  '/onboarding': { user: reader('starting-reader@example.test') },
  // A visitor's own book: no made-up account holds an index fund.
  '/portfolio/index-or-stocks': INDEX_OR_STOCKS_STATES[0],
  '/plan': { user: reader('trying-reader@example.test') },
  '/track-record/trade/[id]': DID_IT_PAY_STATES[0],
  '/twin': { user: reader('bolder-reader@example.test') },
};
/** The company with something stored for every card its page has. */
const ADDRESSES: Record<string, string> = { ...DYNAMIC, '/tickers/[symbol]': '/tickers/PLTR', '/tickers/[symbol]/events': '/tickers/PLTR/events', '/tickers/[symbol]/more': '/tickers/PLTR/more' };

/** Two frames for the new width to be laid out, and a moment for what loads or redraws when it comes into view. */
const settle = async (page: Page, ms: number) => {
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await page.waitForTimeout(ms);
};

PAGES.forEach((route, at) => {
  const name = route.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home';
  for (const theme of ['light', 'dark'] as const) {
    test(`every page: ${route} in ${theme}`, { tag: at % 2 ? '@second-half' : '@first-half' }, async ({ page, browserName, isMobile }) => {
      const address = ADDRESSES[route] ?? route;
      expect(address, `${route} needs a made-up id in tests/e2e/routes.ts`).not.toContain('[');
      const { user, before } = OTHERS[route] ?? { user: MOST, before: undefined };
      await page.setViewportSize({ width: PHONES[0], height: 812 });
      await page.addInitScript((chosen) => {
        window.localStorage.setItem('lyra-theme', chosen);
        window.localStorage.setItem('lyra.tourSeen', 'true');
      }, theme);
      await signIn(page, user);
      await before?.(page);

      const response = await page.goto(address);
      expect(response?.status(), `${address} answered with an error`).toBeLessThan(400);
      await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined);
      expect(new URL(page.url()).pathname, `${address} sent the signed-in reader somewhere else`).toBe(address);
      await expectNoCrash(page);
      await expect.poll(() => page.evaluate(() => (document.querySelector('main') ?? document.body).innerText.trim().length), { message: 'the page has no words of its own' }).toBeGreaterThan(40);
      // An iPhone lays its scroll bars over the page. Safari's engine on Linux draws bars that cover the edge.
      if (browserName === 'webkit') await page.addStyleTag({ content: '::-webkit-scrollbar { display: none; }' });
      // The library keeps a theme of its own, and starts dark whatever the reader chose.
      if (route === '/visual-library') await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: theme }).click();

      for (const width of isMobile ? PHONES : [...PHONES, 1280]) {
        const height = width < 700 ? 812 : 900;
        await page.setViewportSize({ width, height });
        await settle(page, 0);
        const { length, past } = await page.evaluate(() => ({ length: document.documentElement.scrollHeight, past: document.documentElement.scrollWidth - window.innerWidth }));
        // As tall as the page, so a bar fixed to the bottom of the screen is drawn there and not across the middle.
        await page.setViewportSize({ width, height: Math.min(Math.max(length, height), LONGEST) });
        await settle(page, 250);
        await page.screenshot({ path: `signed-in-pictures/every-page/${browserName}/${name}-${width}-${theme}.png` });
        if (past > 0 && theme === 'light') {
          mkdirSync('signed-in-pictures/sideways', { recursive: true });
          writeFileSync(`signed-in-pictures/sideways/every-page-${browserName}-${name}-${width}.txt`, `${address} at ${width} in ${browserName} scrolls sideways by ${past}px\n`);
        }
      }
    });
  }
});
