#!/usr/bin/env node
/**
 * Lyra phone walk - every page (derived from src/app) at 375px and 390px in Solo mode.
 *
 * Per page: sideways overflow in px, text under 12px, tap targets under 44px, and whether the first
 * meaningful content starts above the fold. Read-only: every non-GET browser request is aborted.
 *
 * Start the app with no Supabase env (that is Solo), then:
 *   PLAYWRIGHT_FROM=<dir holding node_modules/playwright-core> [CHROMIUM_PATH=<browser>] \
 *   node lyra-ux/walk-mobile.mjs --origin http://localhost:3044 \
 *     [--routes /radar,/ipos] [--widths 375,390] [--report lyra-ux/x.md] [--shots <dir>] [--check]
 * --check exits 1 if any walked page overflows, has small text a small tap target or a control drawn under 28px.
 */
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { BODY_FLOOR_PX, CONTROL_FLOOR_PX, measureMobile, TAP_FLOOR_PX, TEXT_FLOOR_PX } from './mobile-measure.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? fallback : argv[i + 1];
};
const ORIGIN = String(arg('origin', 'http://localhost:3044')).replace(/\/$/, '');
const WIDTHS = arg('widths', '375,390').split(',').map(Number);
const SHOTS = arg('shots');
const REPORT = arg('report');

const require = createRequire(join(process.env.PLAYWRIGHT_FROM ?? root, 'noop.js'));
const { chromium } = require('playwright-core');

const DYNAMIC = { '/tickers/[symbol]': '/tickers/NVDA', '/ipos/[symbol]': '/ipos/FIGR', '/themes/[slug]': null, '/themes/[slug]/[part]': '/themes/cybersecurity/where-the-money-is', '/themes/[slug]/[part]/all': '/themes/cybersecurity/funds/all', '/themes/[slug]/idea': '/themes/cybersecurity/idea' };

function deriveRoutes(dir = join(root, 'src/app'), prefix = '') {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === 'api' || entry.name.startsWith('_')) continue;
      out.push(...deriveRoutes(join(dir, entry.name), entry.name.startsWith('(') ? prefix : `${prefix}/${entry.name}`));
    } else if (entry.name === 'page.tsx') {
      out.push(prefix || '/');
    }
  }
  return out.sort();
}

const routes = arg('routes') ? arg('routes').split(',') : deriveRoutes();
// CHROMIUM_PATH points at an already downloaded browser when playwright-core expects a newer one.
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const results = [];
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

for (const width of WIDTHS) {
  const context = await browser.newContext({
    viewport: { width, height: width >= 390 ? 844 : 812 },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
    timezoneId: 'Australia/Sydney',
    locale: 'en-AU',
  });
  await context.addCookies(['lyra_onboarded', 'lyra_explore'].map((name) => ({ name, value: '1', url: ORIGIN })));
  await context.route('**/*', (route) => (route.request().method() === 'GET' ? route.continue() : route.abort()));

  for (const pattern of routes) {
    const page = await context.newPage();
    let route = pattern;
    try {
      if (pattern === '/themes/[slug]') {
        await page.goto(`${ORIGIN}/themes`, { waitUntil: 'load', timeout: 300_000 });
        route = (await page.evaluate(() => document.querySelector('a[href^="/themes/"]')?.getAttribute('href'))) ?? '/themes/ai-infrastructure';
      } else if (DYNAMIC[pattern]) {
        route = DYNAMIC[pattern];
      }
      await page.goto(`${ORIGIN}${route}`, { waitUntil: 'load', timeout: 300_000 });
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
      await page.waitForTimeout(700);
      const final = new URL(page.url()).pathname;
      const m = await page.evaluate(measureMobile, { textFloor: TEXT_FLOOR_PX, tapFloor: TAP_FLOOR_PX, controlFloor: CONTROL_FLOOR_PX, bodyFloor: BODY_FLOOR_PX });
      if (SHOTS) {
        const slug = route === '/' ? 'home' : route.slice(1).replaceAll('/', '_');
        await page.screenshot({ path: join(SHOTS, `${slug}-${width}.png`), scale: 'css' });
      }
      results.push({ route: pattern, final, width, ...m });
      console.log(
        `${width} ${pattern}${final !== route ? ` -> ${final}` : ''} overflow=${m.overflow} small=${m.smallCount} tap=${m.tapCount} short=${m.shortCount} body=${m.bodyCount} fold=${m.aboveFold === false ? `NO(${m.contentTop})` : 'ok'}`,
      );
    } catch (error) {
      results.push({ route: pattern, width, failed: String(error.message).split('\n')[0] });
      console.log(`${width} ${pattern} FAILED ${results.at(-1).failed}`);
    }
    await page.close();
  }
  await context.close();
}
await browser.close();

const ok = results.filter((r) => !r.failed);
const totals = WIDTHS.map((width) => {
  const rows = ok.filter((r) => r.width === width);
  const sum = (k) => rows.reduce((a, r) => a + r[k], 0);
  return `${width}px: ${rows.length} pages, ${rows.filter((r) => r.overflow > 0).length} overflow, ${sum('smallCount')} small text, ${sum('tapCount')} small targets, ${sum('shortCount')} controls drawn under 28px, ${sum('bodyCount')} body text under 14px, ${rows.filter((r) => r.aboveFold === false).length} below the fold`;
});
console.log(totals.join('\n'));
console.log(`failed: ${results.length - ok.length}`);

if (REPORT) {
  const cell = (r) =>
    r.failed ? 'failed' : `${r.overflow} | ${r.smallCount} | ${r.tapCount} | ${r.shortCount} | ${r.bodyCount} | ${r.aboveFold === false ? `no (${r.contentTop}px)` : 'yes'}`;
  const [a, b] = WIDTHS;
  const lines = [
    `# Phone walk ${new Date().toLocaleDateString('en-CA', { timeZone: 'Australia/Sydney' })}`,
    '',
    `Solo mode, \`node lyra-ux/walk-mobile.mjs\`. Text floor ${TEXT_FLOOR_PX}px, tap floor ${TAP_FLOOR_PX}px (a global hit-area pseudo-element counts).`,
    '',
    ...totals.map((t) => `- ${t}`),
    '',
    `| Page | ${a}: overflow px | small text | small targets | drawn <28 | body <14 | content above fold |${b ? ` ${b}: overflow px | small text | small targets | drawn <28 | body <14 | content above fold |` : ''}`,
    `|---|---|---|---|---|---|---|${b ? '---|---|---|---|---|---|' : ''}`,
    ...routes.map((route) => {
      const row = (width) => results.find((r) => r.route === route && r.width === width);
      const redirected = row(a)?.final && !route.includes('[') && row(a).final !== route ? ` (-> ${row(a).final})` : '';
      return `| ${route}${redirected} | ${cell(row(a))} |${b ? ` ${cell(row(b))} |` : ''}`;
    }),
    '',
  ];
  writeFileSync(REPORT, lines.join('\n'));
}
if (arg('json')) writeFileSync(arg('json'), JSON.stringify(results, null, 1));

if (argv.includes('--check')) {
  const bad = results.filter((r) => r.failed || r.overflow > 0 || r.smallCount > 0 || r.tapCount > 0 || r.shortCount > 0);
  process.exit(bad.length ? 1 : 0);
}
