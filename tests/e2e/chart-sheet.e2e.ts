import { asReturningVisitor, expect, test } from './support';

/** The kit's parts for the charts and the pane (kit-charts-lyra-draw-1-v3.html), measured in the visual library. */
// 360 is where the words of a tight table used to grow back to 14px while the room had not.
for (const width of [320, 360, 375, 430]) {
  test(`four spans, a picked row, a chart in true pixels and the trail fit at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');

    const table = page.getByRole('table', { name: 'Example: four spans side by side' });
    await expect(table).toBeVisible();
    expect(await table.evaluate((node) => node.parentElement!.scrollWidth - node.parentElement!.clientWidth), 'four spans show at once').toBeLessThanOrEqual(0);

    const card = page.getByRole('region', { name: 'Example list with a picked row' });
    const edges = await card.evaluate((node) => {
      const [outer, row] = [node, node.querySelector('[data-picked]')!].map((part) => part.getBoundingClientRect()) as [DOMRect, DOMRect];
      return { left: row.left - outer.left, right: outer.right - row.right };
    });
    // The card's own border is 1px at most.
    for (const edge of [edges.left, edges.right]) {
      expect(edge, 'the tint reaches the card and never leaves it').toBeGreaterThanOrEqual(-0.5);
      expect(edge).toBeLessThanOrEqual(1.5);
    }

    const chart = page.getByRole('img', { name: 'Example: three names rose and two fell' });
    await expect(chart.locator('text').first()).toBeVisible();
    const drawn = await chart.evaluate((node) => {
      const frame = node.parentElement!.getBoundingClientRect();
      const words = [...node.querySelectorAll('text')].map((word) => word.getBoundingClientRect());
      const matrix = (node as SVGSVGElement).getScreenCTM()!;
      return { across: matrix.a, down: matrix.d, size: parseFloat(getComputedStyle(node.querySelector('text')!).fontSize), over: Math.max(frame.left - words[0]!.left, words[words.length - 1]!.right - frame.right) };
    });
    expect(drawn.across, 'nothing is stretched').toBeCloseTo(1, 2);
    expect(drawn.down).toBeCloseTo(1, 2);
    expect(drawn.size).toBeGreaterThanOrEqual(12);
    expect(drawn.over, 'the words stay inside').toBeLessThanOrEqual(1);

    const trail = page.getByRole('navigation', { name: 'How you got here' });
    await expect(trail.getByRole('button', { name: 'Back to EXA' })).toBeVisible();
    for (const step of await trail.getByRole('button').all()) {
      const box = (await step.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(43.5);
      expect(box.width).toBeGreaterThanOrEqual(43.5);
    }
  });
}
