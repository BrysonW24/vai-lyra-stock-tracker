import type { Page } from '@playwright/test';
import { CHARTS } from '../../playwright.signed-in.config';
import { expect, expectNoCrash, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * The charts on a whole made-up scan (`scan` in rows.json), at every width and in both colours, for a person to set
 * beside their drawings. They come from the copy of the app that reaches nothing outside, so a picture is the same
 * every run. The folder:
 *   signed-in-pictures/charts/<frame>-<width>-<theme>-<engine>.png        the chart
 *   signed-in-pictures/charts/<frame>-<width>-<theme>-<engine>-page.png   the page it is on
 * What a picture cannot be trusted for is checked here: a tile a finger can press with its words at the top, no word cut, no sideways scroll.
 */
const WIDTHS = [320, 375, 430, 1280];
const charts = reader('charts-reader@example.test');
const MAP = '[data-heat-tile]';

interface Frame {
  name: string;
  path: string;
  /** The chart on the page. */
  chart: (page: Page) => ReturnType<Page['locator']>;
  user?: typeof charts;
  open?: (page: Page) => Promise<void>;
  /** A frame that draws no map on purpose. */
  noMap?: boolean;
}
const visibleTile = (page: Page, name: RegExp) => page.locator('[data-map]:visible').getByRole('button', { name }).first();
const FRAMES: Frame[] = [
  { name: 'heat-home', path: '/', chart: (page) => page.locator('[data-market-map]') },
  { name: 'heat-sectors', path: '/market', chart: (page) => page.locator('main') },
  { name: 'heat-sector', path: '/market/technology', chart: (page) => page.locator('main') },
  { name: 'heat-sector-pressed', path: '/market/technology', chart: (page) => page.locator('main'), open: (page) => visibleTile(page, /^AVGO /).click() },
  {
    name: 'heat-sector-smaller', path: '/market/technology', chart: (page) => page.locator('main'),
    open: async (page) => {
      const smaller = visibleTile(page, /^\d+ smaller /);
      if (await smaller.count()) await smaller.click();
    },
  },
  { name: 'heat-portfolio', path: '/portfolio', chart: (page) => page.getByRole('region', { name: 'What you hold, by size' }) },
  { name: 'heat-one-holding', path: '/portfolio', user: reader('one-name-reader@example.test'), chart: (page) => page.getByText('there is nothing to compare yet'), noMap: true },
  { name: 'heat-states', path: '/visual-library', chart: (page) => page.locator('[data-heat-states]') },
];

/** Every tile that takes a press is at least 44 each way with its words whole, and the page does not scroll sideways. */
function faults(floor: number) {
  const found: string[] = [];
  const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (over > 0) found.push(`the page scrolls sideways by ${over}px`);
  for (const tile of document.querySelectorAll<HTMLElement>('[data-heat-tile]')) {
    const press = tile.querySelector<HTMLElement>('a, button');
    if (!press || press.getClientRects().length === 0) continue;
    const { width, height } = press.getBoundingClientRect();
    const name = press.getAttribute('aria-label');
    const words = press.querySelector('b');
    if (words && words.getBoundingClientRect().top - press.getBoundingClientRect().top > 12) found.push(`${name} does not start at the top of its tile`);
    if (Math.min(width, height) < floor) found.push(`${name} is ${width.toFixed(1)} x ${height.toFixed(1)}`);
    for (const words of press.querySelectorAll<HTMLElement>('b, span')) if (words.scrollWidth > words.clientWidth + 1) found.push(`${name} has a word cut`);
    if (press.scrollHeight > press.clientHeight + 1) found.push(`${name} has a line cut`);
  }
  const rows = [...document.querySelectorAll<HTMLElement>('[aria-label="Largest first"], [aria-label="Your largest names"]')].flatMap((card) => [...card.querySelectorAll<HTMLElement>('a .truncate')]);
  for (const ticker of rows) if (ticker.scrollWidth > ticker.clientWidth) found.push(`${ticker.textContent} is cut in its row`);
  return found;
}

for (const { name, path, chart, user = charts, open, noMap } of FRAMES) {
  for (const width of WIDTHS) {
    for (const theme of ['light', 'dark'] as const) {
      test(`${name} at ${width} in ${theme}`, async ({ page }) => {
        const engine = page.context().browser()!.browserType().name();
        const height = width < 700 ? 812 : 900;
        await page.setViewportSize({ width, height });
        await page.addInitScript((chosen) => {
          window.localStorage.setItem('lyra-theme', chosen);
          window.localStorage.setItem('lyra.tourSeen', 'true');
        }, theme);
        await signIn(page, user);
        const response = await page.goto(`${CHARTS}${path}`);
        expect(response?.status(), `${path} answered with an error`).toBeLessThan(400);
        expect(new URL(page.url()).pathname).toBe(path);
        // An iPhone lays its scroll bars over the page. Safari's engine on Linux draws bars that cover the edge.
        if (engine === 'webkit') await page.addStyleTag({ content: '::-webkit-scrollbar { display: none; }' });
        await expect(chart(page).first()).toBeVisible({ timeout: 30_000 });
        if (!noMap) await expect(page.locator(`${MAP}:visible`).first()).toBeVisible();
        await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined);
        // The library keeps a theme of its own, and starts dark whatever the reader chose.
        if (path === '/visual-library') await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: theme }).click();
        await open?.(page);
        await expectNoCrash(page);
        await expect(page.locator('html[data-theme="light"]'), `the page is not in ${theme}`).toHaveCount(theme === 'light' ? 1 : 0);
        expect(await page.evaluate(faults, 43.9)).toEqual([]);

        const file = `signed-in-pictures/charts/${name}-${width}-${theme}-${engine}`;
        // As tall as the page, so a bar fixed to the bottom is drawn there and not across the chart.
        const length = await page.evaluate(() => document.documentElement.scrollHeight);
        if (length > height) await page.setViewportSize({ width, height: length });
        await chart(page).first().screenshot({ path: `${file}.png` });
        await page.screenshot({ path: `${file}-page.png`, fullPage: true });
      });
    }
  }
}
