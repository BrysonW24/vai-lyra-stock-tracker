import { chromium, webkit } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * Home's Markets card. Its figures arrive after the page is drawn, and its lines after them, so the card has one
 * height whatever it says, or everything under it on Home moves. Each tile is pressed, so none may be small, and no
 * word on a tile may be cut short.
 */
for (const engine of [chromium, webkit]) {
  test(`the Markets card keeps one height in every state, in ${engine.name()}`, async ({ baseURL }) => {
    const browser = await engine.launch();
    const page = await browser.newPage({ baseURL, viewport: { width: 320, height: 852 } });
    await asReturningVisitor(page);
    await page.goto('/visual-library/markets');
    const cards = page.locator('[data-markets]');
    await expect(cards).toHaveCount(11);
    for (const width of [320, 359, 360, 375, 393, 430, 768, 1280]) {
      await page.setViewportSize({ width, height: 852 });
      const seen = await cards.evaluateAll((all) => all.map((card) => {
        const wrong: string[] = [];
        const body = card.querySelector('[data-markets-body]')!.getBoundingClientRect();
        for (const tile of card.querySelectorAll('ul[aria-label="Markets by region"] a')) {
          const box = tile.getBoundingClientRect();
          if (box.height < 44 || box.width < 44) wrong.push(`${tile.textContent} is ${box.width} by ${box.height}`);
          if (box.right > body.right + 0.5 || box.bottom > body.bottom + 0.5) wrong.push(`${tile.textContent} leaves the card`);
          for (const words of tile.querySelectorAll('span')) {
            if (words.children.length === 0 && words.scrollWidth > words.clientWidth) wrong.push(`"${words.textContent}" is cut short`);
          }
        }
        // Where each tile sits in the card, for the states that draw the four: waiting for figures, and with them.
        const places = Array.from(card.querySelectorAll('ul[aria-label="Markets by region"] a')).map((tile) => {
          const box = tile.getBoundingClientRect();
          return [box.left - body.left, box.top - body.top, box.width, box.height].map(Math.round).join(' ');
        }).join(' | ');
        return { name: card.getAttribute('data-markets'), height: Math.round(card.getBoundingClientRect().height), wrong, places };
      }));
      for (const card of seen) expect(card.wrong, `${card.name} at ${width}`).toEqual([]);
      expect(new Set(seen.map((card) => card.height)).size, `one height at ${width}: ${JSON.stringify(seen.map(({ name, height }) => [name, height]))}`).toBe(1);
      // A tile is in one place and one size in every state that draws it, so nothing drops when the figures arrive.
      const drawn = seen.filter((card) => card.places);
      expect(drawn.length, `states with tiles at ${width}`).toBeGreaterThanOrEqual(8);
      expect(new Set(drawn.map((card) => card.places)).size, `one place for each tile at ${width}: ${JSON.stringify(drawn.map(({ name, places }) => [name, places]))}`).toBe(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `sideways at ${width}`).toBeLessThanOrEqual(0);
    }
    await browser.close();
  });
}
