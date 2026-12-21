import { asReturningVisitor, expect, test } from './support';

/** The kit's `EndsLine`, asked for by the RSI topic page. Only a browser can say where the two ends land. */
for (const width of [320, 375, 1280]) {
  test(`the two ends of a scale sit at each edge, whole, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');

    const left = page.getByText('Below 30 oversold', { exact: true });
    const at = await left.evaluate((end) => {
      const box = (el: Element) => el.getBoundingClientRect();
      const line = box(end.parentElement!);
      const [low, high] = [box(end), box(end.nextElementSibling!)];
      return {
        fromTheLeft: low.left - line.left,
        fromTheRight: line.right - high.right,
        // Side by side with room between them, or the right one on a line of its own.
        apart: high.top >= low.bottom ? 'own line' : high.left - low.right >= 11.5 ? 'side by side' : 'too close',
        // One line of 14px words each: a phrase cut in two would be twice this.
        tallest: Math.max(low.height, high.height),
      };
    });

    expect(Math.abs(at.fromTheLeft)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(at.fromTheRight)).toBeLessThanOrEqual(0.5);
    expect(at.apart).not.toBe('too close');
    expect(at.tallest).toBeLessThan(30);
    if (width === 1280) expect(at.apart).toBe('side by side');
  });
}
