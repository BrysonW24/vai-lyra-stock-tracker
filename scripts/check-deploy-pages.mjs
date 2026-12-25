#!/usr/bin/env node
/**
 * After a deploy, opens the pages a reader lands on in a real browser and fails on an error page or an error boundary.
 * scripts/check-deploy-health.mjs proves the version is live and that three addresses answer. A page can answer 200
 * and still draw "This page hit a problem" once its own code runs, which only a browser sees.
 *
 * It opens Home, Updates, Portfolio and a stock page twice: as a visitor with no account, and in Look around (the
 * read-only tour, which is one cookie and no account). A visitor is sent on to the welcome or sign-in page from the
 * pages that need an account, and that page is then the one checked. Look around must get the page it asked for, so
 * a tour that stopped working fails. No sign-in, no secret, nothing is pressed or typed, and no message goes to
 * anyone. The pages' visitor counts are stopped in this browser, so a deploy adds no made-up visits.
 *
 * What counts as a failed page is scripts/lib/page-faults.mjs. The log names the page, how it was opened and a fixed
 * reason, never the page's own words.
 *
 * Usage: APP_BASE_URL=https://... node scripts/check-deploy-pages.mjs
 * Exit 0 = every page opened. Exit 1 = a page failed, or the browser could not be started.
 */
import { chromium } from '@playwright/test';
import { landingFault, pageFault } from './lib/page-faults.mjs';

const BASE = (process.env.APP_BASE_URL || 'https://vai-lyra-stock-tracker.vercel.app').replace(/\/$/, '');
/** A stock in every scan and in the sample data, so both readers have a page for it. */
const PAGES = [
  { name: 'Home', path: '/' },
  { name: 'Updates', path: '/updates' },
  { name: 'Portfolio', path: '/portfolio' },
  { name: 'a stock page', path: '/tickers/NVDA' },
];
const READERS = [
  { name: 'signed out', cookies: [] },
  { name: 'Look around', cookies: [{ name: 'lyra_demo', value: '1', url: BASE }] },
];
/** How long a page has to finish drawing after it answers, and how long its text must then hold still. */
const DRAWN_MS = 30_000;
const STILL_MS = 2_000;
/** Vercel's page views and page speeds (src/components/VisitorCounts.tsx): their script and what it sends. */
const VISITOR_COUNTS = /\/_vercel\/(insights|speed-insights)\//;

async function open(context, path, reader) {
  const page = await context.newPage();
  const logged = [];
  page.on('console', (message) => {
    if (message.type() === 'error') logged.push(message.text());
  });
  try {
    const answer = await page.goto(`${BASE}${path}`, { waitUntil: 'domcontentloaded', timeout: 45_000 });
    await page.waitForLoadState('load', { timeout: DRAWN_MS }).catch(() => {});
    // The loading screen gives way to the page, so read it once its words have stopped changing.
    let text = '';
    const until = Date.now() + DRAWN_MS;
    while (Date.now() < until) {
      const before = await page.innerText('body').catch(() => '');
      await page.waitForTimeout(STILL_MS);
      text = await page.innerText('body').catch(() => '');
      // Lyra's loading screens mark their main part as busy (src/app/loading.tsx): that is not the page yet.
      const loading = await page.locator('main[aria-busy="true"]').count().catch(() => 0);
      if (text === before && text.trim().length >= 40 && loading === 0) break;
    }
    const landed = new URL(page.url()).pathname;
    const main = await page.locator('main').first().innerText({ timeout: 1_000 }).catch(() => null);
    return { fault: landingFault({ reader, asked: path, landed }) ?? pageFault({ status: answer?.status(), text, main, logged }), landed };
  } catch (error) {
    return { fault: error?.name === 'TimeoutError' ? 'the page did not answer in 45 seconds' : 'the page could not be opened', landed: null };
  } finally {
    await page.close();
  }
}

process.stdout.write(`deploy-pages: opening ${PAGES.length} pages on ${BASE}, ${READERS.map((reader) => reader.name).join(' and ')}\n`);
const failures = [];
let browser;
try {
  browser = await chromium.launch();
  for (const reader of READERS) {
    const context = await browser.newContext({ serviceWorkers: 'block', locale: 'en-AU', timezoneId: 'Australia/Sydney' });
    await context.route(VISITOR_COUNTS, (route) => route.abort());
    if (reader.cookies.length) await context.addCookies(reader.cookies);
    for (const { name, path } of PAGES) {
      let seen = await open(context, path, reader.name);
      // One more try, so a single slow answer from the site is not a failed deploy.
      if (seen.fault) {
        process.stdout.write(`  again - ${name}, ${reader.name}: ${seen.fault}\n`);
        seen = await open(context, path, reader.name);
      }
      const where = seen.landed && seen.landed !== path ? `, sent on to ${seen.landed}` : '';
      if (seen.fault) {
        failures.push(`${name} (${path}), ${reader.name}: ${seen.fault}${where}`);
        process.stdout.write(`  FAIL - ${name}, ${reader.name}: ${seen.fault}${where}\n`);
      } else process.stdout.write(`  ok - ${name}, ${reader.name}${where}\n`);
    }
    await context.close();
  }
} catch {
  failures.push('the browser could not be started');
  process.stdout.write('  FAIL - the browser could not be started\n');
} finally {
  await browser?.close();
}

if (failures.length > 0) {
  process.stdout.write(`\ndeploy-pages FAIL - ${failures.length} of ${PAGES.length * READERS.length} did not open on ${BASE}\n`);
  for (const failure of failures) process.stdout.write(`::error::${failure}\n`);
  process.exit(1);
}
process.stdout.write(`\ndeploy-pages OK - ${PAGES.length * READERS.length} pages opened with no error page and no error boundary\n`);
