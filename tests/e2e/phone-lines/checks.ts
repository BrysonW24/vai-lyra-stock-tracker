import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from '../support';

/**
 * Lists on a phone, in Chromium and in Safari's engine: no word is split over two lines, no line is cut by
 * its box, and nothing scrolls sideways. Each run leaves its pictures in import-shots, which CI keeps.
 */
const faults = (page: Page, rows: string) =>
  page.evaluate((selector) => {
    const found: string[] = [];
    for (const row of document.querySelectorAll(selector)) {
      const text = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
      for (let node = text.nextNode() as Text | null; node; node = text.nextNode() as Text | null) {
        // A hyphen is a fair place to end a line, so each side of it is its own word.
        for (const word of node.data.matchAll(/[^\s-]+-?/g)) {
          const range = document.createRange();
          range.setStart(node, word.index);
          range.setEnd(node, word.index + word[0].length);
          const lines = new Set([...range.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top)));
          if (lines.size > 1) found.push(`split: ${word[0]}`);
        }
      }
      for (const el of row.querySelectorAll('*')) {
        if (getComputedStyle(el).textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth) found.push(`cut: ${el.textContent}`);
      }
    }
    if (document.documentElement.scrollWidth > window.innerWidth) found.push('scrolls sideways');
    return found;
  }, rows);

export function phoneLines() {
  for (const width of [320, 375, 430]) {
    test.describe(`at ${width}`, () => {
      test.use({ viewport: { width, height: 740 } });

      test('What Lyra found keeps its words whole', async ({ page, browserName }) => {
        await asReturningVisitor(page);
        await page.goto('/findings');
        const row = page.getByRole('button', { name: /research queue/ }).first();
        await row.scrollIntoViewIfNeeded();
        expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        expect(await faults(page, 'main ul.terminal-panel > li')).toEqual([]);
        await page.screenshot({ path: `import-shots/lines-findings-${width}-${browserName}.png` });
      });

      test('What moved shows every ticker and move whole', async ({ page, browserName }) => {
        await asReturningVisitor(page);
        await page.goto('/visual-library');
        const mover = page.locator('a[href="/tickers/AVGO"]', { hasText: '+8.7%' }).first();
        await mover.scrollIntoViewIfNeeded();
        for (const words of ['AVGO', '+8.7%']) await expect(mover.getByText(words, { exact: true })).toBeVisible();
        expect(await mover.evaluate((el) => [...el.querySelectorAll('span')].filter((s) => s.scrollWidth > s.clientWidth && getComputedStyle(s).display !== 'inline').map((s) => s.textContent))).toEqual([]);
        await page.screenshot({ path: `import-shots/lines-movers-${width}-${browserName}.png` });
      });
    });
  }
}
