import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CONTROL_FLOOR_PX, measureMobile, TAP_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { asReturningVisitor, expect, test } from './support';

/**
 * Phone guard: at 375px no page scrolls sideways, sets text under 11px or draws a control under
 * 28px. The measurement is the walker's, so the test and the report cannot disagree.
 */
const TEXT_GUARD_PX = 11;

/** Pages that still fail, with why. Remove a line when the page is fixed; never add one to go green. */
const KNOWN: Record<string, string> = {};

const DYNAMIC: Record<string, string> = {
  // A material of the written catalogue, which needs no database.
  '/commodities/[slug]': '/commodities/copper',
  // One economy figure as its own page: inflation is always in the read, fetched or not available.
  '/economy/[figure]': '/economy/cpi',
  '/small-caps/[symbol]': '/small-caps/POWL',
  '/tickers/[symbol]': '/tickers/NVDA',
  '/tickers/[symbol]/events': '/tickers/NVDA/events',
  '/tickers/[symbol]/more': '/tickers/NVDA/more',
  // A name of the sample run: CI has no database, so the page says the model is not running here.
  '/emerging-winners/[symbol]': '/emerging-winners/QBIT',
  '/education/topics/[id]': '/education/topics/rsi',
  '/education/lesson/[track]/[n]': '/education/lesson/lyra-itself/1',
  '/education/tracks/[track]': '/education/tracks/lyra-itself',
  '/ipos/[symbol]': '/ipos/MRDC9',
  // The first story of the sample news read, which CI serves with no database.
  '/intelligence/[story]': '/intelligence/intel-001',
  // A chart of the registry: CI has no database, so the page says it has no figure.
  '/world/[chart]': '/world/EQ01',
  '/world/then/[route]': '/world/then/oil_up',
  '/themes/[slug]': '/themes/agi-infrastructure',
  // The one theme with approved facts: only it has parts, a longer list and a longer idea.
  '/themes/[slug]/[part]': '/themes/cybersecurity/where-the-money-is',
  '/themes/[slug]/[part]/all': '/themes/cybersecurity/funds/all',
  '/themes/[slug]/idea': '/themes/cybersecurity/idea',
  // A link of the written supply-chain research, which CI serves with no database.
  '/supply-chain/[link]': '/supply-chain/agi-transformers-switchgear',
};

function routes(dir = join(process.cwd(), 'src/app'), prefix = ''): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) {
      if (entry.name === 'api' || entry.name.startsWith('_')) return [];
      return routes(join(dir, entry.name), `${prefix}/${entry.name}`);
    }
    return entry.name === 'page.tsx' ? [prefix || '/'] : [];
  });
}

test.use({ viewport: { width: 375, height: 812 } });

for (const route of routes()) {
  test(`phone fit: ${route}`, async ({ page }) => {
    test.skip(route in KNOWN, KNOWN[route]);
    await asReturningVisitor(page);
    await page.goto(DYNAMIC[route] ?? route);
    await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
    const found = await page.evaluate(measureMobile, {
      textFloor: TEXT_GUARD_PX,
      tapFloor: TAP_FLOOR_PX,
      controlFloor: CONTROL_FLOOR_PX,
      bodyFloor: 14,
    });
    expect.soft(found.overflow, `sideways scroll: ${found.wide.join(' | ')}`).toBeLessThanOrEqual(0);
    expect.soft(found.small, 'text under 11px').toEqual([]);
    expect.soft(found.short, 'controls drawn under 28px').toEqual([]);
  });
}

test('phone fit: the rating prompt sits above the bottom bar', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/?rate=now');
  const prompt = page.getByTestId('rating-prompt');
  await expect(prompt).toBeVisible();
  const card = (await prompt.boundingBox())!;
  const bar = (await page.getByRole('navigation', { name: 'Primary' }).locator('visible=true').boundingBox())!;
  expect(card.y + card.height).toBeLessThanOrEqual(bar.y);
});
