import { asReturningVisitor, expect, test } from './support';

/**
 * The kit's Plan a trade pieces, `PlanLine`, `RangeBar` and `SpanDashes`, on their frame in the visual
 * library: a full plan, a buy alone, a plan whose costs sit past the target, so it loses there too (its buy 5% from the target),
 * a size bar with two fills and a mark, and a span in dashes. Only a browser can say where the words land.
 */
for (const width of [375, 320]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`the plan pieces stay in their card and keep their words apart at ${width} in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 740 });
      await asReturningVisitor(page);
      await page.goto('/visual-library');
      // The library opens in dark (no data-theme) and has its own switch.
      if (theme === 'light') {
        await page.getByRole('button', { name: 'light', exact: true }).click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
      } else {
        await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'light');
      }

      const card = page.locator('section', { has: page.getByRole('heading', { name: 'Plan a trade: the price line and the range bar' }) });
      await expect(card.locator('[data-plan-line]')).toHaveCount(3);
      const found = await card.evaluate((frame) => {
        const box = (el: Element) => el.getBoundingClientRect();
        const middle = (el: Element) => (box(el).left + box(el).right) / 2;
        const edge = box(frame);
        const pieces = [...frame.querySelectorAll('[data-plan-line], [data-range-bar], [data-span-dashes]')];
        const lines = [...frame.querySelectorAll('[data-plan-line]')].map((line) => {
          const words = [...line.querySelectorAll('[data-plan-word]')].map(box);
          const figures = [...line.querySelectorAll('[data-plan-figure]')].map((figure) => ({ figure: box(figure), side: box(figure.parentElement!) }));
          const tick = line.querySelector('[data-plan-costs]');
          const target = line.querySelector('[data-plan-dot="target"]');
          return {
            words: words.length,
            // Words in reading order with less than 4px between two of them.
            touching: words.slice(1).filter((word, order) => word.left - words[order].right < 4).length,
            // One line of 12px words over one line of price: a wrapped word would be taller.
            tallest: Math.max(...words.map((word) => word.height)),
            // A figure with less than 2px of its shade on either side of it.
            cut: figures.filter(({ figure, side }) => figure.left < side.left + 2 || figure.right > side.right - 2).length,
            figures: figures.length,
            tick: tick ? middle(tick) : null,
            buy: middle(line.querySelector('[data-plan-dot="buy"]')!),
            target: target ? middle(target) : null,
            buyWords: middle(line.querySelector('[data-plan-word="buy"]')!),
            greens: line.querySelectorAll('[class*="positive"]').length,
            buyFill: getComputedStyle(line.querySelector('[data-plan-dot="buy"]')!).backgroundColor,
            stopFill: line.querySelector('[data-plan-dot="stop"]') ? getComputedStyle(line.querySelector('[data-plan-dot="stop"]')!).backgroundColor : null,
            keys: [...line.querySelectorAll('[data-plan-key]')].map((key) => key.textContent),
          };
        });
        const track = frame.querySelector('[data-range-fill]')!.parentElement!;
        return {
          // Anything drawn past either edge of the card.
          outside: pieces.flatMap((piece) => [piece, ...piece.querySelectorAll('*')]).filter((part) => box(part).width > 0 && (box(part).left < edge.left - 0.5 || box(part).right > edge.right + 0.5)).length,
          lines,
          fills: [...frame.querySelectorAll('[data-range-fill]')].map((fill) => box(fill).width / box(track).width),
          dashes: [...frame.querySelectorAll('[data-span-dash]')].map((dash) => box(dash).width),
        };
      });

      expect(found.outside).toBe(0);
      const [full, buyAlone, costsPast] = found.lines;
      for (const line of found.lines) {
        expect(line.touching).toBe(0);
        expect(line.tallest).toBeLessThan(40);
        expect(line.cut).toBe(0);
      }
      // The full plan: three sets of words, both figures in their shade, the buy's words under its dot,
      // and the costs tick between the buy and the target.
      expect(full.words).toBe(3);
      expect(full.figures).toBe(2);
      expect(Math.abs(full.buyWords - full.buy)).toBeLessThanOrEqual(8);
      expect(full.tick).not.toBeNull();
      expect(full.tick!).toBeGreaterThan(full.buy);
      expect(full.tick!).toBeLessThan(full.target!);
      // A buy alone: its words under its dot, in the middle.
      expect(buyAlone.words).toBe(1);
      expect(Math.abs(buyAlone.buyWords - buyAlone.buy)).toBeLessThanOrEqual(8);
      // Costs past the target: no tick, and the key still says the price. The gain's side is too narrow
      // for its figure, so that is under the picture too.
      expect(costsPast.words).toBe(3);
      expect(costsPast.tick).toBeNull();
      expect(costsPast.keys).toEqual(['-US$1,800.00 at the target', 'Costs covered: US$104.00']);
      // It loses at the target, so nothing in it is the gain's green, and its buy dot is not the red beside it.
      expect(costsPast.greens).toBe(0);
      expect(costsPast.buyFill).not.toBe(costsPast.stopFill);
      // Each fill is as wide as its share of the track.
      expect(found.fills).toHaveLength(2);
      expect(Math.abs(found.fills[0] - 0.365)).toBeLessThan(0.01);
      expect(Math.abs(found.fills[1] - 0.455)).toBeLessThan(0.01);
      // Four dashes, each one drawn.
      expect(found.dashes).toHaveLength(4);
      for (const dash of found.dashes) expect(dash).toBeGreaterThan(8);
    });
  }
}
