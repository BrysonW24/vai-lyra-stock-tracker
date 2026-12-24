import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { appRoutes, DYNAMIC } from '../e2e/routes';
import { expect, stubTickerLookup, test } from '../e2e/support';
import { reader, signIn } from '../signed-in/session';
import { stopWrites, walkPage, type Walk } from './walker';

/**
 * Follows every link and presses every button, as a visitor who chose Look around and as a signed-in reader, at phone
 * and laptop widths. What it will not press, and why, is one list in rules.ts, and each match is printed in the report.
 *
 * It runs against the build of the signed-in pictures: the unchanged app with a made-up database, so there is no real
 * account, no secret, nothing to send with and no paid AI. A red here is a fault on a screen. It goes to the lane that
 * owns the screen; it is not quietened here.
 */
const READERS = {
  'look around': (page: Page) => page.context().addCookies([{ name: 'lyra_demo', value: '1', domain: 'localhost', path: '/' }]),
  'signed in': (page: Page) => signIn(page, reader('alerts-reader@example.test')),
} as const;

const ROUTES = appRoutes().sort();
const slug = (text: string) => text.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home';

async function ready(page: Page, as: keyof typeof READERS, writes: string[]) {
  await stopWrites(page, writes);
  await stubTickerLookup(page);
  // The first-visit tour would cover Home. It has its own tests.
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
  await READERS[as](page);
}

for (const as of Object.keys(READERS) as (keyof typeof READERS)[]) {
  for (const route of ROUTES) {
    test(`${as}: ${route}`, async ({ page, problems, browser, baseURL }, info) => {
      const writes: string[] = [];
      await ready(page, as, writes);
      const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, timezoneId, locale } = info.project.use;
      const walk: Walk = {
        as, width: info.project.name, origin: baseURL!, routes: ROUTES, problems, writes, browser,
        freshPage: async () => {
          const context = await browser.newContext({ baseURL, viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, timezoneId, locale, serviceWorkers: 'block' });
          const fresh = await context.newPage();
          fresh.on('close', () => void context.close());
          await context.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (blocked) => blocked.fulfill({ status: 200, body: '' }));
          await ready(fresh, as, []);
          return fresh;
        },
      };
      const report = await walkPage(page, DYNAMIC[route] ?? route, walk);
      mkdirSync('walk-report/pages', { recursive: true });
      writeFileSync(`walk-report/pages/${slug(as)}--${info.project.name}--${slug(route)}.json`, JSON.stringify(report, null, 1));
      expect(report.faults.map((one) => `${one.what}: ${one.detail}   [${one.path.join(' > ')}]`)).toEqual([]);
    });
  }
}
