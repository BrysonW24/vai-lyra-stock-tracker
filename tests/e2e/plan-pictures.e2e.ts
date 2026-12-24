import { asReturningVisitor, expect, test } from './support';

/**
 * The kit's `PlanLine` (Plan a trade), on the examples in the visual library: a usual plan, one with the buy
 * 5% from the stop, and one with a long figure in a side just wide enough to be given it. Only a browser
 * can say whether the words under the dots cross or leave the piece, and whether a figure fits its shade.
 */
for (const width of [320, 375, 1280]) {
  test(`a plan's price line keeps its words apart, inside it and whole at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');

    const lines = page.locator('[data-plan-line]');
    await expect(lines).toHaveCount(3);
    const found = await lines.evaluateAll((pieces) =>
      pieces.map((piece) => {
        const box = (el: Element) => el.getBoundingClientRect();
        const own = box(piece);
        const words = [...piece.querySelectorAll('[data-plan-word]')].map(box);
        const figures = [...piece.querySelectorAll('[data-plan-figure]')].map((figure) => ({ figure: box(figure), side: box(figure.parentElement!) }));
        const dot = box(piece.querySelector('[data-plan-dot="buy"]')!);
        const buy = box(piece.querySelector('[data-plan-word="buy"]')!);
        return {
          words: words.length,
          // Words past either edge of the piece.
          outside: words.filter((word) => word.left < own.left - 0.5 || word.right > own.right + 0.5).length,
          // Words in reading order with less than 4px between two of them.
          touching: words.slice(1).filter((word, order) => word.left - words[order].right < 4).length,
          // One line of 12px words over one line of price: a wrapped word would be taller.
          tallest: Math.max(...words.map((word) => word.height)),
          // A figure with less than 2px of shade on either side of it.
          cut: figures.filter(({ figure, side }) => figure.left < side.left + 2 || figure.right > side.right - 2).length,
          figures: figures.length,
          // How far the middle of the buy's words is from the middle of its dot.
          buyOff: Math.abs((buy.left + buy.right) / 2 - (dot.left + dot.right) / 2),
        };
      }),
    );

    const [usual, nearTheStop, longFigure] = found;
    for (const piece of found) {
      expect(piece.words).toBe(3);
      expect(piece.outside).toBe(0);
      expect(piece.touching).toBe(0);
      expect(piece.tallest).toBeLessThan(40);
      expect(piece.cut).toBe(0);
    }
    // With room, the buy's words sit under its dot.
    expect(usual.buyOff).toBeLessThanOrEqual(8);
    expect(usual.figures).toBe(2);
    // 5% from the stop there is no room under the dot: the words stop beside the stop's, and its side holds no figure.
    expect(nearTheStop.figures).toBe(1);
    // "-$12,400.00" is given a side of 37% of the line, and fits it.
    expect(longFigure.figures).toBe(2);
  });
}
