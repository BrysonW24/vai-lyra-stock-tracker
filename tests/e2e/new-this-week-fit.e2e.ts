import { chromium, webkit } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * Home's New this week. Its figures arrive after the page is drawn, so the card has one height whatever it says, or
 * everything under it moves. A third of a phone is narrow, so no word may break or leave its tile either.
 */
for (const engine of [chromium, webkit]) {
  test(`the card keeps one height and every word whole, in ${engine.name()}`, async ({ baseURL }) => {
    const browser = await engine.launch();
    const page = await browser.newPage({ baseURL, viewport: { width: 320, height: 852 } });
    await asReturningVisitor(page);
    await page.goto('/visual-library/new-this-week');
    const cards = page.locator('[data-week]');
    await expect(cards).toHaveCount(5);
    // Drawn before it is measured. The page arrives behind the loading screen with its cards in the document but hidden
    // for a moment, and a hidden tile measures 0 by 0: that failed once on GitHub and passed on a second try (run 51764625411).
    await expect(cards.last().locator('[data-new-this-week] a').last()).toBeVisible();
    for (const width of [320, 359, 360, 375, 393, 430, 768, 1280]) {
      await page.setViewportSize({ width, height: 852 });
      const seen = await cards.evaluateAll((all) => all.map((card) => {
        const wrong: string[] = [];
        for (const link of card.querySelectorAll('[data-new-this-week] a')) {
          const tile = link.getBoundingClientRect();
          if (tile.height < 44 || tile.width < 44) wrong.push(`${link.textContent} is ${tile.width} by ${tile.height}`);
          const node = link.querySelector('[data-week-label]')!.firstChild!;
          for (const word of (node.textContent ?? '').matchAll(/\S+/g)) {
            const range = document.createRange();
            range.setStart(node, word.index);
            range.setEnd(node, word.index + word[0].length);
            const box = range.getBoundingClientRect();
            if (range.getClientRects().length > 1 || box.right > tile.right - 4) wrong.push(`"${word[0]}" does not fit`);
          }
        }
        return { name: card.getAttribute('data-week'), height: Math.round(card.getBoundingClientRect().height), wrong };
      }));
      for (const card of seen) expect(card.wrong, `${card.name} at ${width}`).toEqual([]);
      expect(new Set(seen.map((card) => card.height)).size, `one height at ${width}: ${JSON.stringify(seen.map(({ name, height }) => [name, height]))}`).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `sideways at ${width}`).toBeLessThanOrEqual(0);
    }
    await browser.close();
  });
}
