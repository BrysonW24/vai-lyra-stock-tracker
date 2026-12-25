/**
 * A theme's ten parts and its longer lists, in Chrome's engine and in Safari's, at the three phone widths they
 * are drawn for. Each opens, stays inside the screen, and keeps its words and taps at a size that can be used.
 */
import { CONTROL_FLOOR_PX, measureMobile, TAP_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { getThemeFacts, PARTS, themesWithFacts } from '../../src/lib/theme-facts';
import { asReturningVisitor, expect, expectNoCrash, test } from './support';

const pagesOf = (slug: string) => ['', ...PARTS.map(({ id }) => `/${id}`), ...PARTS.filter(({ id }) => getThemeFacts(slug)!.parts[id].all).map(({ id }) => `/${id}/all`)];

/** Words written over two lines with no space or hyphen where they part: "Humanoi" above "ds". */
function wordsBrokenInTwo(main: Element): string[] {
  const broken: string[] = [];
  const texts = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const text = texts.currentNode as Text;
    if (text.parentElement?.closest('.sr-only, svg')) continue;
    for (const word of text.data.matchAll(/[^\s\-\u2010-\u2014/]+/g)) {
      const range = document.createRange();
      range.setStart(text, word.index);
      range.setEnd(text, word.index + word[0].length);
      // Safari's engine also reports an empty box, at the end of the line above, for "Wave" in a "D-Wave" that wraps.
      const lines = [...range.getClientRects()].filter(({ width }) => width > 0).map(({ top }) => Math.round(top));
      if (new Set(lines).size > 1) broken.push(word[0]);
    }
  }
  return broken;
}

/** Names on one chart with no gap between them: "30M Berger" up against the scale's own "30M". */
function namesTouching(main: Element): string[] {
  const touching: string[] = [];
  for (const chart of main.querySelectorAll('[role="img"]')) {
    const names = new Map<Element, { said: string; left: number; right: number; top: number; bottom: number }>();
    const texts = document.createTreeWalker(chart, NodeFilter.SHOW_TEXT);
    while (texts.nextNode()) {
      const text = texts.currentNode as Text;
      const own = text.parentElement!;
      const range = document.createRange();
      range.selectNodeContents(text);
      const box = range.getBoundingClientRect();
      if (own.closest('.sr-only, svg') || !text.data.trim() || box.width === 0) continue;
      // The bold figure and the name after it are one label, placed on the chart together.
      const label = own.closest('.absolute') ?? own;
      const was = names.get(label);
      names.set(label, was
        ? { said: `${was.said}${text.data}`, left: Math.min(was.left, box.left), right: Math.max(was.right, box.right), top: Math.min(was.top, box.top), bottom: Math.max(was.bottom, box.bottom) }
        : { said: text.data, left: box.left, right: box.right, top: box.top, bottom: box.bottom });
    }
    const all = [...names.values()];
    all.forEach((one, at) => all.slice(at + 1).forEach((other) => {
      const across = Math.max(one.left, other.left) - Math.min(one.right, other.right);
      const over = Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top);
      if (across < 2 && over > 4) touching.push(`${one.said} | ${other.said}`);
    }));
  }
  return touching;
}

// One page to a test, measured at each width. Going on to the next page in the same test leaves this one while its
// files are still arriving, and Safari's engine then reports every one it cancels as an error of the page.
for (const route of themesWithFacts().flatMap((slug) => pagesOf(slug).map((part) => `/themes/${slug}${part}`))) {
  test(`${route} fits a phone`, async ({ page, problems }) => {
    await page.setViewportSize({ width: 320, height: 812 });
    await asReturningVisitor(page);
    const response = await page.goto(route);
    expect(response?.status(), route).toBeLessThan(400);
    await page.waitForLoadState('networkidle', { timeout: 6_000 }).catch(() => {});
    await expectNoCrash(page);
    for (const width of [320, 375, 430]) {
      await page.setViewportSize({ width, height: 812 });
      const found = await page.evaluate(measureMobile, { textFloor: 11, tapFloor: TAP_FLOOR_PX, controlFloor: CONTROL_FLOOR_PX, bodyFloor: 14 });
      expect.soft(found.overflow, `${route} scrolls sideways at ${width}: ${found.wide.join(' | ')}`).toBeLessThanOrEqual(0);
      expect.soft(found.small, `${route} at ${width}: text under 11px`).toEqual([]);
      expect.soft(found.short, `${route} at ${width}: controls drawn under 28px`).toEqual([]);
      const pressed = await page.evaluate(measureMobile, { textFloor: 11, tapFloor: TAP_FLOOR_PX, controlFloor: CONTROL_FLOOR_PX, bodyFloor: 14, selector: 'main', includeInlineLinks: true });
      expect(pressed.targetCount, `${route} at ${width}: nothing to press was found`).toBeGreaterThan(0);
      const cut = await page.getByRole('radio').evaluateAll((tabs) => tabs.filter((tab) => tab.scrollWidth > tab.clientWidth).map((tab) => tab.textContent));
      expect.soft(cut, `${route} at ${width}: a tab narrower than its word`).toEqual([]);
      expect.soft(pressed.tapCount, `${route} at ${width}: press areas under 44px: ${pressed.tap.join(' | ')}`).toBe(0);
      // Every tab is opened, as a closed one has no lines to measure. The first is open again for the next width.
      const tabs = await page.locator('main').getByRole('radio').all();
      for (const tab of tabs.length > 0 ? [...tabs, tabs[0]!] : [null]) {
        await tab?.click();
        const broken = await page.locator('main').evaluate(wordsBrokenInTwo);
        expect.soft(broken, `${route} at ${width}: words broken in two`).toEqual([]);
        const touching = await page.locator('main').evaluate(namesTouching);
        expect.soft(touching, `${route} at ${width}: names on a chart run together`).toEqual([]);
      }
    }
    expect(problems.filter((problem) => /#418|#423|#425|hydrat|did not match|uncaught/i.test(problem))).toEqual([]);
  });
}

test('the kinds of money open one at a time, and Next goes on to the last part', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/themes/cybersecurity/money-going-in');
  await expect(page.getByText('Agreed, not finished')).toBeVisible();
  await page.getByRole('radio', { name: 'Governments' }).click();
  await expect(page.getByText('A$89.3M')).toBeVisible();
  await expect(page.getByText('Agreed, not finished')).toBeHidden();
  await page.getByRole('link', { name: 'Next: What could go wrong' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'What could go wrong' })).toBeVisible();
});

test('every square in the crowd is one size, as each stands for the same number of robots', async ({ page }) => {
  await asReturningVisitor(page);
  for (const width of [320, 430]) {
    await page.setViewportSize({ width, height: 812 });
    await page.goto('/themes/robotics-automation/what-they-sell');
    const wide = await page.getByRole('img', { name: /86 squares/ }).locator('.aspect-square').evaluateAll((squares) => squares.map((square) => square.getBoundingClientRect().width));
    expect(wide).toHaveLength(87);
    expect(Math.max(...wide) - Math.min(...wide), `at ${width}`).toBeLessThan(0.5);
  }
});
