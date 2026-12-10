import { asReturningVisitor, expect, test } from './support';

/**
 * The investigation graph in a real browser, because jsdom lays nothing out.
 *
 * From 640px up the drawing is fitted to its card, so it must never scroll sideways, and its type is
 * sized so a label still paints at 11px however small the drawing is (walk rows 367 and 368; before,
 * the labels painted at about 7.8 to 10.4px, and a fixed 760px drawing scrolled on a tablet).
 * On a phone the drawing is replaced by a list, so every node can be reached (row 563).
 */
const DRAWING = 'svg[aria-label="Investigation relationship graph"]';

for (const viewport of [
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'laptop', width: 1280, height: 800 },
]) {
  test.describe(`${viewport.name}, ${viewport.width}px wide`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test(`graph on a ${viewport.name}: labels paint at 11px or more and nothing scrolls sideways`, async ({ page }) => {
      await asReturningVisitor(page);
      await page.goto('/graph');

      const labels = page.locator(`${DRAWING} text`);
      await expect(labels.first()).toBeVisible();
      // The type is sized once the drawing has been measured; wait for that to settle.
      await expect
        .poll(async () =>
          labels.evaluateAll((nodes) =>
            Math.min(...nodes.map((node) => parseFloat(getComputedStyle(node).fontSize) * ((node as SVGTextElement).getScreenCTM()?.a ?? 0))),
          ),
        )
        .toBeGreaterThanOrEqual(10.99);

      const painted = await labels.evaluateAll((nodes) =>
        nodes.map((node) => {
          const text = node as SVGTextElement;
          // The font size is in the drawing's own units; the screen matrix says how large one unit paints.
          const scale = text.getScreenCTM()?.a ?? 0;
          return { label: text.textContent ?? '', fontPx: parseFloat(getComputedStyle(text).fontSize) * scale, boxHeight: text.getBoundingClientRect().height };
        }),
      );
      expect(painted.length).toBeGreaterThan(0);
      for (const label of painted) {
        // A hair under 11 is float rounding in the matrix, not a smaller label.
        expect(label.fontPx, `"${label.label}" painted font size`).toBeGreaterThanOrEqual(10.99);
        expect(label.boxHeight, `"${label.label}" painted height`).toBeGreaterThanOrEqual(10.99);
      }

      const fit = await page.evaluate((selector) => {
        const svg = document.querySelector(selector)!;
        const card = svg.closest('[data-graph-card]')!;
        return {
          drawing: svg.getBoundingClientRect().width,
          card: card.clientWidth,
          cardScroll: card.scrollWidth,
          page: document.documentElement.scrollWidth,
          screen: window.innerWidth,
        };
      }, DRAWING);
      expect(fit.drawing, 'the drawing is no wider than its card').toBeLessThanOrEqual(fit.card + 1);
      expect(fit.cardScroll, 'the card does not scroll sideways').toBeLessThanOrEqual(fit.card + 1);
      expect(fit.page, 'the page does not scroll sideways').toBeLessThanOrEqual(fit.screen + 1);
    });
  });
}

test.describe('phone, 375px wide', () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test('graph on a phone: every node is in a list that can be reached, and nothing scrolls sideways', async ({ page }) => {
    await asReturningVisitor(page);
    await page.goto('/graph');

    const rows = page.locator('button[data-node-row]');
    await expect(rows.first()).toBeVisible();
    await expect(page.locator(DRAWING)).toBeHidden();

    // One row for every node the drawing holds.
    const drawn = await page.locator(`${DRAWING} g[data-node]`).count();
    expect(drawn).toBeGreaterThan(1);
    await expect(rows).toHaveCount(drawn);

    for (let index = 0; index < drawn; index += 1) {
      const row = rows.nth(index);
      await row.scrollIntoViewIfNeeded();
      await expect(row).toBeVisible();
      const measured = await row.evaluate((button: Element) => {
        const box = button.getBoundingClientRect();
        const sizes = Array.from(button.querySelectorAll('span')).filter((span) => span.textContent?.trim() && !span.querySelector('span')).map((span) => parseFloat(getComputedStyle(span).fontSize));
        return { height: box.height, left: box.left, right: box.right, smallest: Math.min(...sizes), text: button.textContent ?? '' };
      });
      expect(measured.height, `row ${index} height`).toBeGreaterThanOrEqual(44);
      expect(measured.smallest, `row ${index} text size`).toBeGreaterThanOrEqual(12);
      expect(measured.left, `row ${index} left edge`).toBeGreaterThanOrEqual(0);
      expect(measured.right, `row ${index} right edge`).toBeLessThanOrEqual(375);
      expect(measured.text, `row ${index} is not cut short`).not.toContain('…');
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376);
  });
});
