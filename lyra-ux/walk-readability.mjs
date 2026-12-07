#!/usr/bin/env node
/**
 * Lyra readability walk - the vd-ux-ui measured walk adapted to this app.
 *
 * Walks every route (derived from src/app, never hardcoded) at 375x812 and 1440x900 and records
 * per route: status, final path, console/page errors, 4xx/5xx requests, horizontal overflow,
 * text under the floor (12px on phones, 11px on desktop), touch targets under 44px, clamped or
 * truncated copy, axe colour-contrast failures, sample/demo labelling, May/June 2026 dates,
 * em dashes, and a screenshot. Read-only: every non-GET request from the browser is aborted.
 *
 * Playwright is not a dependency of this app, so point at an install:
 *   PLAYWRIGHT_FROM=<dir holding node_modules/playwright-core> \
 *   node lyra-ux/walk-readability.mjs --origin http://localhost:3042 --out <dir> \
 *     [--cookies lyra_explore=1] [--routes /radar,/filings] [--widths 375,1440] [--no-shots] [--theme light|dark]
 * AXE_PATH defaults to the app's own node_modules/axe-core.
 */
import { createRequire } from 'node:module';
import { mkdirSync, readdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? fallback : argv[i + 1];
};
const ORIGIN = String(arg('origin', 'http://localhost:3042')).replace(/\/$/, '');
const OUT = arg('out');
const WIDTHS = arg('widths', '375,1440').split(',').map(Number);
const SHOTS = !argv.includes('--no-shots');
const THEME = arg('theme', 'light');
if (!OUT) {
  console.error('required: --out <dir>');
  process.exit(2);
}

const require = createRequire(join(process.env.PLAYWRIGHT_FROM ?? root, 'noop.js'));
const { chromium } = require('playwright-core');
const axePath = process.env.AXE_PATH ?? join(root, 'node_modules/axe-core/axe.min.js');
const AXE = existsSync(axePath) ? readFileSync(axePath, 'utf8') : null;

const DYNAMIC = { '[symbol]': { ipos: null, tickers: 'NVDA' }, '[slug]': { themes: null } };

function deriveRoutes(dir = join(root, 'src/app'), prefix = '') {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name === 'api' || entry.name.startsWith('_')) continue;
      const seg = entry.name.startsWith('(') ? prefix : `${prefix}/${entry.name}`;
      out.push(...deriveRoutes(join(dir, entry.name), seg));
    } else if (entry.name === 'page.tsx') {
      out.push(prefix || '/');
    }
  }
  return out.sort();
}

/** Runs in the page. */
function measure({ textFloor, mobile }) {
  const doc = document.documentElement;
  const visible = (el) => {
    if (el.closest('details:not([open])') && !el.closest('summary')) return false;
    if (el.closest('[aria-hidden="true"], .sr-only')) return false;
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || r.height <= 1) return false;
    // Off-canvas drawers are not on screen.
    if (r.right <= 0 || r.left >= doc.clientWidth + 400) return false;
    for (let n = el; n && n !== doc; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false;
    }
    return true;
  };
  const clean = (t) => t.replace(/\s+/g, ' ').trim();
  const describe = (el) =>
    `${el.tagName.toLowerCase()} "${clean(el.getAttribute('aria-label') || el.textContent || '').slice(0, 44)}"`;

  const small = [];
  let textNodes = 0;
  let minSize = 99;
  const truncated = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'OPTION'].includes(el.tagName)) continue;
    const own = clean([...el.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join(' '));
    const s = getComputedStyle(el);
    const clamp = Number(s.webkitLineClamp) > 0 && el.scrollHeight > el.clientHeight + 2;
    const ellipsis = s.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1;
    if ((clamp || ellipsis) && visible(el)) truncated.push(`${describe(el)}${clamp ? ' [clamp]' : ''}`);
    if (!own || !visible(el)) continue;
    textNodes += 1;
    let size = parseFloat(s.fontSize);
    // SVG text scales with its viewBox: measure what actually paints.
    const svg = el.ownerSVGElement;
    if (svg && svg.viewBox?.baseVal?.width) size *= svg.getBoundingClientRect().width / svg.viewBox.baseVal.width;
    if (size < textFloor - 0.05) {
      small.push(`${size.toFixed(1)}px ${own.slice(0, 36)}`);
      minSize = Math.min(minSize, size);
    }
  }

  const tiny = [];
  if (mobile) {
    const controls = document.querySelectorAll(
      'button, a[href], input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab], [role=switch]',
    );
    for (const el of controls) {
      if (!visible(el)) continue;
      // WCAG 2.5.8: a link inside a sentence is exempt.
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.closest('p, li, td')) {
        const para = el.closest('p, li, td');
        if (clean(para.textContent).length > clean(el.textContent).length + 12) continue;
      }
      let box = el;
      if (el.tagName === 'INPUT' && el.closest('label')) box = el.closest('label');
      const r = box.getBoundingClientRect();
      // The transparent hit-area pseudo-element (globals.css) counts: it takes the tap.
      const after = getComputedStyle(box, '::after');
      const hit = after.content !== 'none' && after.position === 'absolute' ? parseFloat(after.height) || 0 : 0;
      if (Math.max(r.height, hit) < 43.5 || r.width < 24) tiny.push(`${Math.round(r.width)}x${Math.round(r.height)} ${describe(el)}`);
    }
  }

  const wide = [];
  if (doc.scrollWidth > doc.clientWidth + 1) {
    for (const el of document.body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.right > doc.clientWidth + 1 && visible(el)) wide.push(`${describe(el)} +${Math.round(r.right - doc.clientWidth)}`);
      if (wide.length >= 5) break;
    }
  }

  const text = document.body.innerText;
  const main = document.querySelector('main');
  return {
    title: document.title,
    h1: [...document.querySelectorAll('h1')].filter(visible).map((h) => clean(h.textContent)).join(' | '),
    chars: clean((main ?? document.body).innerText).length,
    overflow: doc.scrollWidth - doc.clientWidth,
    wide,
    textNodes,
    smallCount: small.length,
    minSize: small.length ? Number(minSize.toFixed(1)) : null,
    small: [...new Set(small)].slice(0, 12),
    tinyCount: tiny.length,
    tiny: [...new Set(tiny)].slice(0, 14),
    truncatedCount: truncated.length,
    truncated: [...new Set(truncated)].slice(0, 10),
    sampleLabel: [...new Set(text.match(/\b(sample|demo|illustrative|example data|not live|curated)\b/gi) ?? [])].map((s) => s.toLowerCase()),
    oldDates: [...new Set(text.match(/\b(\d{1,2} (May|Jun|June)( 2026)?|(May|Jun|June) \d{1,2},? 2026|2026-0[56]-\d\d|(May|June?) 2026)\b/gi) ?? [])].slice(0, 6),
    emDashes: (text.match(/[—–]/g) ?? []).length,
    errorText: (text.match(/(application error|something went wrong|unhandled|could not load|failed to load|unavailable|not found|no data)[^\n]{0,60}/gi) ?? []).slice(0, 4),
    text,
  };
}

const browser = await chromium.launch();
const cookies = String(arg('cookies', '') || '')
  .split(',')
  .filter(Boolean)
  .map((pair) => {
    const [name, value] = pair.split('=');
    return { name, value, url: ORIGIN };
  });

const only = arg('routes');
let routes = only ? only.split(',') : deriveRoutes();
mkdirSync(join(OUT, 'shots'), { recursive: true });
const results = [];

for (const width of WIDTHS) {
  const mobile = width < 760;
  const context = await browser.newContext({
    viewport: { width, height: mobile ? 812 : 900 },
    isMobile: mobile,
    hasTouch: mobile,
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  if (cookies.length) await context.addCookies(cookies);
  await context.addInitScript((theme) => localStorage.setItem('lyra-theme', theme), THEME);
  await context.route('**/*', (route) => (route.request().method() === 'GET' ? route.continue() : route.abort()));

  for (const pattern of routes) {
    const page = await context.newPage();
    const errors = [];
    const bad = [];
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message.slice(0, 160)}`));
    page.on('console', (m) => {
      if (m.type() === 'error' && !/ERR_FAILED|ERR_ABORTED|Failed to load resource/.test(m.text())) errors.push(m.text().slice(0, 160));
    });
    page.on('response', (r) => {
      if (r.status() >= 400) bad.push(`${r.status()} ${r.url().replace(ORIGIN, '').slice(0, 90)}`);
    });
    let route = pattern;
    try {
      if (route.includes('[')) {
        const [, section, param] = route.split('/');
        let value = DYNAMIC[param]?.[section];
        if (!value) {
          await page.goto(`${ORIGIN}/${section}`, { waitUntil: 'load', timeout: 300_000 });
          await page.waitForTimeout(1500);
          const href = await page.evaluate(
            (s) => document.querySelector(`a[href^="/${s}/"]`)?.getAttribute('href') ?? null,
            section,
          );
          value = href?.split('/')[2]?.split('?')[0] ?? (section === 'ipos' ? 'FIGR' : 'ai-infrastructure');
          errors.length = 0;
          bad.length = 0;
        }
        route = `/${section}/${value}`;
      }
      const response = await page.goto(`${ORIGIN}${route}`, { waitUntil: 'load', timeout: 300_000 });
      await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
      await page.waitForTimeout(700);
      // The Next dev-mode badge is not part of the product.
      await page.addStyleTag({ content: 'nextjs-portal { display: none }' });
      const m = await page.evaluate(measure, { textFloor: mobile ? 12 : 11, mobile });
      let contrast = [];
      let contrastCount = 0;
      if (AXE) {
        await page.addScriptTag({ content: AXE });
        const axe = await page.evaluate(() =>
          window.axe.run(document, { runOnly: ['color-contrast'], resultTypes: ['violations'] }),
        );
        const nodes = axe.violations.flatMap((v) => v.nodes);
        contrastCount = nodes.length;
        contrast = [
          ...new Set(
            nodes.map((n) => {
              const d = n.any[0]?.data ?? {};
              return `${d.contrastRatio}:1 ${d.fgColor} on ${d.bgColor} ${d.fontSize ?? ''}`;
            }),
          ),
        ].slice(0, 8);
      }
      const slug = route === '/' ? 'home' : route.slice(1).replaceAll('/', '_');
      if (SHOTS) await page.screenshot({ path: join(OUT, 'shots', `${slug}-${width}.jpg`), type: 'jpeg', quality: 55 });
      const { text, ...rest } = m;
      writeFileSync(join(OUT, `${slug}-${width}.txt`), text);
      results.push({
        route, width, status: response?.status() ?? null,
        final: page.url().replace(ORIGIN, '') || '/',
        ...rest, contrastCount, contrast,
        errors: [...new Set(errors)].slice(0, 6), bad: [...new Set(bad)].slice(0, 6),
      });
    } catch (error) {
      results.push({ route, width, failed: String(error.message).split('\n')[0] });
    }
    await page.close();
    const r = results.at(-1);
    console.log(
      r.failed
        ? `${width} ${route} FAILED ${r.failed}`
        : `${width} ${route} ${r.status}${r.final !== route ? `->${r.final}` : ''} ov=${r.overflow} small=${r.smallCount} tap=${r.tinyCount} trunc=${r.truncatedCount} contrast=${r.contrastCount} err=${r.errors.length}`,
    );
    writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 1));
  }
  await context.close();
}
await browser.close();

for (const width of WIDTHS) {
  const rows = results.filter((r) => r.width === width && !r.failed);
  const sum = (k) => rows.reduce((a, r) => a + (r[k] ?? 0), 0);
  console.log(
    `TOTAL ${width}: routes=${rows.length} overflow=${rows.filter((r) => r.overflow > 1).length} small=${sum('smallCount')} tap=${sum('tinyCount')} trunc=${sum('truncatedCount')} contrast=${sum('contrastCount')} errors=${rows.filter((r) => r.errors.length).length}`,
  );
}
