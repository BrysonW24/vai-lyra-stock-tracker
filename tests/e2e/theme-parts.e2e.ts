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
      if (new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size > 1) broken.push(word[0]);
    }
  }
  return broken;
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
