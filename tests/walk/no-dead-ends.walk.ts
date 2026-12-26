import { mkdirSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { appRoutes, DYNAMIC } from '../e2e/routes';
import { expect, stubTickerLookup, test } from '../e2e/support';
import { reader, signIn } from '../signed-in/session';
import { PAGES_AT_LEAST } from './rules';
import { pressTimes, stopWrites, walkPage, type Walk } from './walker';

/**
 * Follows every link and presses every button, as a visitor who chose Look around and as a signed-in reader, at phone
 * and laptop widths. What it will not press, and why, is one list in rules.ts, and each match is printed in the report.
 *
 * ONE EXCEPTION, by ruling: 28 buttons on /visual-library, the team's page of sample parts, do nothing on purpose. They
 * are named one by one in rules.ts (SAMPLE_BUTTONS), pressed all the same, and listed in the report. A new one is a red.
 * Links there are followed, the page must open without errors, and the exception ends, as a red, the day any page of the
 * app leads there. It covers no other page.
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

// THROWAWAY, never merged: one suspect switched off at a time. A constructed sheet changes no element of the page.
const VARIANT = process.env.VARIANT ?? 'as it is';
const CHARTS = 'What a trade makes or loses at each end price, and a price inside a band';
const OFF: Record<string, string> = {
  'as it is': '',
  'no smooth scrolling': 'html { scroll-behavior: auto !important; }',
  'journey still': '[class*="animate-journey-pulse"] { animation: none !important; }',
  'less motion': '',
  'no chart frame': '',
};
async function switchOff(page: Page) {
  if (!(VARIANT in OFF)) throw new Error(`No such way: ${VARIANT}`);
  if (VARIANT === 'less motion') await page.emulateMedia({ reducedMotion: 'reduce' });
  if (VARIANT === 'no chart frame') await page.addInitScript((title) => {
    const hide = () => { for (const heading of document.querySelectorAll('h2')) { const part = heading.textContent === title ? heading.closest('section') : null; if (part && part.style.display !== 'none') part.style.setProperty('display', 'none', 'important'); } };
    new MutationObserver(hide).observe(document, { childList: true, subtree: true });
  }, CHARTS);
  const css = OFF[VARIANT];
  if (css) await page.addInitScript((text) => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(text);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }, css);
}

async function ready(page: Page, as: keyof typeof READERS, writes: string[]) {
  await stopWrites(page, writes);
  await switchOff(page);
  await stubTickerLookup(page);
  // The first-visit tour would cover Home. It has its own tests.
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
  await READERS[as](page);
}

for (const as of Object.keys(READERS) as (keyof typeof READERS)[]) {
  test(`${as}: no page has dropped out of the walk`, () => {
    expect(ROUTES.length, 'fewer pages than PAGES_AT_LEAST in rules.ts').toBeGreaterThanOrEqual(PAGES_AT_LEAST);
    // For report.mjs, which fails when a part reports fewer pages than the app has.
    mkdirSync('walk-report', { recursive: true });
    writeFileSync('walk-report/wanted.json', JSON.stringify({ pages: ROUTES.length }));
  });

  for (const route of ROUTES) {
    test(`${as}: ${route}`, async ({ page, problems, browser, baseURL }, info) => {
      const writes: string[] = [];
      await ready(page, as, writes);
      const { viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, timezoneId, locale } = info.project.use;
      const walk: Walk = {
        as, width: `${info.project.name} ${info.repeatEachIndex + 1}`, minutes: 20, origin: baseURL!, routes: ROUTES, problems, writes, browser,
        freshPage: async () => {
          const context = await browser.newContext({ baseURL, viewport, userAgent, isMobile, hasTouch, deviceScaleFactor, timezoneId, locale, serviceWorkers: 'block' });
          const fresh = await context.newPage();
          fresh.on('close', () => void context.close());
          await context.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (blocked) => blocked.fulfill({ status: 200, body: '' }));
          await ready(fresh, as, []);
          return fresh;
        },
      };
      // Proof that the switch took hold, read on a page of its own.
      const proof = await walk.freshPage();
      await proof.goto(DYNAMIC[route] ?? route);
      await proof.waitForTimeout(3_000);
      console.log(`SWITCH ${JSON.stringify({ way: VARIANT, walk: `${as}, ${walk.width}`, ...(await proof.evaluate((title) => ({
        scrolling: getComputedStyle(document.documentElement).scrollBehavior,
        running: document.getAnimations().filter((one) => one.playState === 'running').map((one) => (one as CSSAnimation).animationName ?? 'transition'),
        chartFrame: [...document.querySelectorAll('h2')].filter((heading) => heading.textContent === title).map((heading) => heading.getClientRects().length > 0),
      }), CHARTS)) })}`);
      await proof.close();
      const report = await walkPage(page, DYNAMIC[route] ?? route, walk);
      mkdirSync('walk-report/pages', { recursive: true });
      writeFileSync(`walk-report/pages/${slug(as)}--${slug(walk.width)}--${slug(route)}.json`, JSON.stringify(report, null, 1));
      const times = pressTimes.get(walk.width) ?? [];
      console.log(`WALK ${JSON.stringify({ way: VARIANT, walk: `${as}, ${walk.width}`, seconds: report.seconds, presses: times.length, faults: report.faults, slowest: [...times].sort((a, b) => b.hover + b.press - a.hover - a.press).slice(0, 6) })}`);
      expect(report.faults.map((one) => `${one.what}: ${one.detail}   [${one.path.join(' > ')}]${one.waiting ? `   (${one.waiting})` : ''}`)).toEqual([]);
    });
  }
}
