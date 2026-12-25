import type { Page } from '@playwright/test';
import { CHARTS } from '../../playwright.signed-in.config';
import { expect, expectNoCrash, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * The charts on a whole made-up scan (`scan` in rows.json), at every width and in both colours, for a person to set
 * beside their drawings. They come from the copy of the app that reaches nothing outside, so a picture is the same
 * every run. The folder:
 *   signed-in-pictures/charts/<frame>-<width>-<theme>-<engine>.png        the chart
 *   signed-in-pictures/charts/<frame>-<width>-<theme>-<engine>-page.png   the page it is on; a page too tall for one
 *                                                                         picture goes on in -page-2.png and so on
 * What a picture cannot be trusted for is checked here: a tile a finger can press with its words at the top, no word cut, no sideways scroll.
 */
const WIDTHS = [320, 375, 430, 1280];
/** Safari's engine takes no picture over 32,767px, and the visual library is longer than that on the narrowest phone. */
const TALLEST = 30_000;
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
const main = (page: Page) => page.locator('main');
const toDots = async (page: Page) => {
  await page.getByRole('radio', { name: 'Dots' }).click();
  await expect(page.locator('[data-dot]').first()).toBeAttached();
};
/** A press a finger's width off the dot, as a thumb lands. */
const pressDot = async (page: Page, symbol: string) => {
  // Brought to the middle of the screen first, as a reader scrolls to it. At once: the site scrolls smoothly, and a place read on the way is wrong.
  await page.locator(`[data-dot="${symbol}"]`).evaluate((el) => el.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const dot = (await page.locator(`[data-dot="${symbol}"]`).boundingBox())!;
  await page.mouse.click(dot.x + dot.width / 2 + 3, dot.y + dot.height / 2 + 3);
  await expect(page.locator(`[data-picked="${symbol}"]`)).toBeVisible();
};
const pressChip = async (page: Page, strip: string, symbol: string) => {
  await page.getByRole('group', { name: strip }).getByRole('button', { name: symbol, exact: true }).click();
  await expect(page.locator(`[data-picked="${symbol}"]`)).toBeVisible();
};
const themesCard = (page: Page) => page.locator('section').filter({ has: page.getByRole('list', { name: 'Themes this week' }) });
const FRAMES: Frame[] = [
  { name: 'dots-one', path: '/radar', chart: main, open: toDots, noMap: true },
  { name: 'dots-another', path: '/radar', chart: main, open: async (page) => { await toDots(page); await pressDot(page, 'NFLX'); }, noMap: true },
  { name: 'dots-off', path: '/radar', chart: main, open: async (page) => { await toDots(page); await pressChip(page, 'No profit', 'SNOW'); }, noMap: true },
  { name: 'dots-list', path: '/radar', chart: main, noMap: true },
  { name: 'movers', path: '/radar', chart: (page) => page.locator('[data-movers]'), noMap: true },
  {
    name: 'movers-open', path: '/radar', chart: (page) => page.locator('[data-movers]'), noMap: true,
    // A wide card shows it all and has no button.
    open: async (page) => { if (page.viewportSize()!.width < 700) await page.getByRole('button', { name: 'More about the Movers strip' }).click(); },
  },
  {
    name: 'dots-list-off', path: '/radar', chart: main, noMap: true,
    open: async (page) => {
      await toDots(page);
      await page.getByRole('button', { name: /not drawn: a figure is missing/ }).click();
      await expect(page.locator('details[open]').first()).toBeVisible();
    },
  },
  { name: 'up-the-list', path: '/visual-library', chart: (page) => page.locator('[data-up-the-list-states]'), noMap: true },
  { name: 'dots-states', path: '/visual-library', chart: (page) => page.locator('[data-dots-states]'), noMap: true },

  // A company with something stored for every card its page has.
  { name: 'stock-page', path: '/tickers/PLTR', chart: main, noMap: true },

  { name: 'heat-home', path: '/', chart: (page) => page.locator('[data-market-map]') },
  {
    name: 'themes-home', path: '/', chart: (page) => themesCard(page), noMap: true,
    // The header is as tall with its days in as while it reads, so nothing under the card moves when they arrive.
    open: async (page) => {
      const line = themesCard(page).getByText(/ or /).first();
      await expect(line).toBeVisible();
      const [read, reading] = await line.evaluate((el) => {
        const tall = () => el.closest('section')!.firstElementChild!.getBoundingClientRect().height;
        const words = el.textContent;
        const drawn = tall();
        el.textContent = 'Five sessions';
        const before = tall();
        el.textContent = words;
        return [drawn, before];
      });
      expect(read).toBe(reading);
    },
  },
  { name: 'holding-up', path: '/market', chart: (page) => page.locator('[data-holding-up]'), noMap: true },
  {
    name: 'holding-up-year', path: '/market', chart: (page) => page.locator('[data-holding-up]'), noMap: true,
    open: (page) => page.locator('[data-holding-up]').getByRole('radio', { name: '1Y' }).click(),
  },
  {
    name: 'themes-turning', path: '/themes', chart: (page) => page.locator('[data-turning]:visible'), noMap: true,
    open: (page) => page.getByRole('radio', { name: 'Turning' }).click(),
  },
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
  { name: 'stock-events', path: '/tickers/PLTR/events', chart: main, noMap: true },
  { name: 'heat-states', path: '/visual-library', chart: (page) => page.locator('[data-heat-states]') },
];

/** Every tile that takes a press is at least 44 each way with its words whole, and the page does not scroll sideways. */
function faults(floor: number) {
  const found: string[] = [];
  const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (over > 0) found.push(`the page scrolls sideways by ${over}px`);
  for (const tile of document.querySelectorAll<HTMLElement>('[data-heat-tile], [data-theme-block]')) {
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
  // The dots' own presses, and their names: whole, on the chart and clear of each other.
  for (const press of document.querySelectorAll<HTMLElement>('[data-scan-dots] button, [data-scan-dots] a, [data-picked] a, [data-scan-names] summary, [data-scan-names] button')) {
    if (press.getClientRects().length === 0) continue;
    const { width, height } = press.getBoundingClientRect();
    if (Math.min(width, height) < floor) found.push(`${press.textContent} is ${width.toFixed(1)} x ${height.toFixed(1)}`);
  }
  for (const strip of document.querySelectorAll<HTMLElement>('[data-strip]')) {
    const chips = [...strip.querySelectorAll<HTMLElement>('button')].filter((chip) => chip.getClientRects().length > 0).map((chip) => chip.getBoundingClientRect());
    if (strip.getClientRects().length > 0 && chips.length === 0) found.push(`${strip.dataset.strip} shows no name`);
    if (chips.some((chip) => chip.right > strip.getBoundingClientRect().right || chip.top !== chips[0]!.top)) found.push(`${strip.dataset.strip} does not fit its names on one line`);
  }
  for (const plot of document.querySelectorAll<HTMLElement>('[data-dot-plot]')) {
    if (window.innerWidth >= 1200 && plot.closest('[data-scan-dots]') && plot.getBoundingClientRect().height < 400 && !plot.closest('[data-dots-states]')) found.push('the chart is not as tall as drawn on a laptop');
    const card = plot.closest('[data-scan-dots]')!.getBoundingClientRect();
    const labels = [...plot.querySelectorAll<HTMLElement>('[data-dot-label]')].filter((label) => label.getClientRects().length > 0).map((label) => ({ name: label.dataset.dotLabel, box: label.getBoundingClientRect() }));
    labels.forEach(({ name, box }, index) => {
      if (box.left < card.left || box.right > card.right) found.push(`${name} runs off the card`);
      for (const other of labels.slice(index + 1)) if (box.left < other.box.right && other.box.left < box.right && box.top + 2 < other.box.bottom && other.box.top + 2 < box.bottom) found.push(`${name} sits on ${other.name}`);
    });
  }
  // The Movers strip: every dot and word on its card, and no name on another.
  for (const strip of document.querySelectorAll<HTMLElement>('[data-movers]')) {
    const card = strip.getBoundingClientRect();
    const words = [...strip.querySelectorAll<HTMLElement>('[data-own-label]')].filter((label) => label.getClientRects().length > 0).map((label) => ({ name: label.dataset.ownLabel, box: label.getBoundingClientRect() }));
    for (const mark of strip.querySelectorAll<HTMLElement>('[data-mover], [data-own-label], [data-middle]')) {
      if (mark.getClientRects().length === 0) continue;
      const box = mark.getBoundingClientRect();
      if (box.left < card.left || box.right > card.right || box.top < card.top) found.push(`${mark.dataset.mover ?? mark.textContent} runs off the Movers strip`);
    }
    words.forEach(({ name, box }, index) => {
      for (const other of words.slice(index + 1)) if (box.left < other.box.right && other.box.left < box.right && box.top + 1 < other.box.bottom && other.box.top + 1 < box.bottom) found.push(`${name} sits on ${other.name} on the Movers strip`);
    });
  }
  const rows = [...document.querySelectorAll<HTMLElement>('[aria-label="Largest first"], [aria-label="Your largest names"]')].flatMap((card) => [...card.querySelectorAll<HTMLElement>('a .truncate')]);
  for (const ticker of rows) if (ticker.scrollWidth > ticker.clientWidth) found.push(`${ticker.textContent} is cut in its row`);
  // A name wraps between its words and never inside one: every word sits on one line. None here is too long for its row.
  for (const name of document.querySelectorAll<HTMLElement>('[data-whole-words]')) {
    const text = name.firstChild;
    if (!(text instanceof Text) || name.getClientRects().length === 0) continue;
    if (name.scrollWidth > name.clientWidth + 1) found.push(`"${text.data}" is cut in its row`);
    for (const word of text.data.matchAll(/\S+/g)) {
      const range = document.createRange();
      range.setStart(text, word.index);
      range.setEnd(text, word.index + word[0].length);
      if (new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size > 1) found.push(`"${word[0]}" breaks inside the word, in "${text.data}"`);
    }
  }
  return found;
}

// What the reader came to Radar for is on the first screen, clear of the bottom bar, with the strip above it.
for (const [width, height] of [[375, 812], [320, 568]] as const) {
  for (const view of ['List', 'Dots'] as const) {
    test(`the Movers strip leaves the ${view} on the first screen at ${width} by ${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
      await signIn(page, charts);
      await page.goto(`${CHARTS}/radar`);
      const strip = page.locator('[data-movers]');
      await expect(strip).toBeVisible({ timeout: 30_000 });
      if (view === 'Dots') await toDots(page);
      const first = view === 'Dots' ? page.locator('[data-dot-plot]').first() : page.locator('main li').filter({ has: page.locator('a[href^="/tickers/"]') }).first();
      await expect(first).toBeVisible();
      // At once: the site scrolls smoothly, and a place read on the way is wrong.
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      const bar = (await page.getByRole('navigation', { name: 'Primary' }).boundingBox())!;
      const [card, top] = [(await strip.boundingBox())!, (await first.boundingBox())!];
      expect.soft(card.height, 'the strip is slim').toBeLessThan(130);
      // The closed strip says where its figures are from, on the counts' own line.
      const [counts, source] = [(await strip.getByText(/\d+\sup\s· \d+\sdown/).boundingBox())!, (await strip.getByText('Yahoo', { exact: true }).boundingBox())!];
      expect.soft(source.y + source.height, 'the source shares the line of the counts').toBeLessThanOrEqual(counts.y + counts.height + 2);
      // The whole of the first row, or a clear part of the dots: 60px of them.
      expect(top.y + (view === 'Dots' ? 60 : top.height), `the ${view} is on screen above the bottom bar at ${Math.round(bar.y)}`).toBeLessThan(bar.y);
    });
  }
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
        // On a laptop Home draws one column, then moves every card into two once the app starts, which makes each card
        // anew. The two columns are what a laptop reader sees, so they are what is measured and pictured.
        if (path === '/' && width >= 1100) await expect(page.locator('[data-home-wide]')).toBeVisible({ timeout: 30_000 });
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
        const whole = await page.evaluate(() => document.documentElement.scrollHeight);
        if (whole <= TALLEST) await page.screenshot({ path: `${file}-page.png`, fullPage: true });
        else
          for (let part = 0; part * TALLEST < whole; part += 1) {
            const y = part * TALLEST;
            await page.screenshot({ path: `${file}-page${part ? `-${part + 1}` : ''}.png`, fullPage: true, clip: { x: 0, y, width, height: Math.min(TALLEST, whole - y) } });
          }
      });
    }
  }
}
