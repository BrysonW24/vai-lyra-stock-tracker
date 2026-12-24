import { readdirSync } from 'node:fs';
import path from 'node:path';
import { asReturningVisitor, expect, expectNoCrash, test } from './support';

/** Real values for the dynamic segments. A new dynamic route must be added here or the suite fails. */
const DYNAMIC: Record<string, string> = {
  // A material of the written catalogue, which needs no database.
  '/commodities/[slug]': '/commodities/copper',
  // One economy figure as its own page: inflation is always in the read, fetched or not available.
  '/economy/[figure]': '/economy/cpi',
  // A name of the sample run: CI has no database, so the page says the model is not running here.
  '/emerging-winners/[symbol]': '/emerging-winners/QBIT',
  '/education/topics/[id]': '/education/topics/rsi',
  '/education/lesson/[track]/[n]': '/education/lesson/lyra-itself/1',
  '/education/tracks/[track]': '/education/tracks/lyra-itself',
  '/filings/[accession]': '/filings/0000000000-26-000000',
  // The first story of the sample news read, which CI serves with no database.
  '/intelligence/[story]': '/intelligence/intel-001',
  '/ipos/[symbol]': '/ipos/SPCX',
  '/small-caps/[symbol]': '/small-caps/POWL',
  // A link of the written supply-chain research, which CI serves with no database.
  '/supply-chain/[link]': '/supply-chain/agi-transformers-switchgear',
  '/themes/[slug]': '/themes/fusion-energy',
  '/tickers/[symbol]': '/tickers/NVDA',
  '/tickers/[symbol]/more': '/tickers/NVDA/more',
  // A part, and a thing it can do, from the written map of how the AI works.
  '/transparency/can-do/[group]': '/transparency/can-do/answer',
  '/transparency/can-do/[group]/[item]': '/transparency/can-do/answer/in-ask',
  '/transparency/parts/[group]': '/transparency/parts/reads',
  '/transparency/parts/[group]/[item]': '/transparency/parts/reads/prices-scores',
  '/transparency/routes/[route]': '/transparency/routes/ask',
  '/transparency/models/[job]': '/transparency/models/chat',
  '/transparency/tests/[item]': '/transparency/tests/useful',
  '/transparency/limits/[item]': '/transparency/limits/trade',
};

/**
 * Bugs found on the 7 Dec 2026 feature walk that are still open. Each entry is narrow on purpose:
 * delete it when the owning lane fixes the bug. See lyra-testing/2026-12-07-feature-walk.md.
 */
const KNOWN_ERRORS: Record<string, RegExp> = {
  '/awards': /React error #418|Hydration|did not match/i,
  '/emerging-winners': /React error #418|Hydration|did not match/i,
};
const KNOWN_SIDEWAYS_SCROLL = new Set<string>();

/** Read the page list from the app itself, so a new page is covered the day it lands. */
function appRoutes(dir = path.join(process.cwd(), 'src', 'app'), prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      if (entry.name === 'api') return [];
      const segment = entry.name.startsWith('(') ? '' : `/${entry.name}`;
      return appRoutes(path.join(dir, entry.name), prefix + segment);
    }
    return entry.name === 'page.tsx' ? [prefix || '/'] : [];
  });
}

const routes = appRoutes().sort();

test('every dynamic route has a sample value', () => {
  expect(routes.filter((route) => route.includes('[') && !DYNAMIC[route])).toEqual([]);
});

for (const route of routes) {
  test(`loads cleanly: ${route}`, async ({ page, problems, isMobile }) => {
    // /onboarding must be visited as a newcomer; everything else as someone already set up.
    if (!route.startsWith('/onboarding')) await asReturningVisitor(page);

    const response = await page.goto(DYNAMIC[route] ?? route);
    expect(response?.status()).toBeLessThan(400);
    await expect(page.locator('body')).not.toBeEmpty();
    // Let client components mount, fetch and hydrate before judging the console.
    await page.waitForTimeout(1500);
    await expectNoCrash(page);

    const known = KNOWN_ERRORS[route];
    expect(problems.filter((problem) => !known?.test(problem))).toEqual([]);

    if (isMobile && !KNOWN_SIDEWAYS_SCROLL.has(route)) {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow, 'page scrolls sideways on a phone').toBeLessThanOrEqual(1);
    }
  });
}
