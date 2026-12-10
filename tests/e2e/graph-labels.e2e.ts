import { asReturningVisitor, expect, test } from './support';

/**
 * The investigation graph's labels are 11 units tall inside a 760-unit drawing, so what a reader gets
 * depends on how wide the drawing is painted. jsdom cannot tell; this measures the painted size in a
 * real browser on a phone, a tablet and a laptop (follow-up to walk rows 367 and 368: from 640px up
 * the drawing used to be 540 to 720px wide, and the labels painted at about 7.8 to 10.4px).
 */
for (const viewport of [
  { name: 'phone', width: 375, height: 812 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'laptop', width: 1280, height: 800 },
]) {
  test.describe(`${viewport.name}, ${viewport.width}px wide`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test(`graph labels paint at 11px or more on a ${viewport.name}`, async ({ page }) => {
      await asReturningVisitor(page);
      await page.goto('/graph');

      const labels = page.locator('svg[aria-label="Investigation relationship graph"] text');
      await expect(labels.first()).toBeVisible();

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
    });
  });
}
