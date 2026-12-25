import { asReturningVisitor, expect, test } from './support';

/** The kit's upright columns (goal-teach-b-v3.html), measured in the visual library: every word clear of the others and inside its card. */
for (const width of [320, 375, 1280]) {
  test(`upright columns and their words fit at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');
    const charts = page.locator('[data-columns-chart]');
    await expect(charts.first()).toBeVisible();
    await expect(charts).toHaveCount(5);
    for (const chart of await charts.all()) {
      const found = await chart.evaluate((node) => {
        const box = (part: Element) => { const { left, right, top, bottom } = part.getBoundingClientRect(); return { left, right, top, bottom }; };
        const all = (mark: string) => [...node.querySelectorAll(mark)].map((part) => ({ says: part.textContent ?? '', ...box(part) }));
        // A figure's own box, not the full width of its column's place.
        const words = [...all('[data-scale]'), ...all('[data-column-text] > span'), ...all('[data-column-tip]'), ...all('[data-foot-word]')];
        const cut = [...node.querySelectorAll('[data-foot-word]')].filter((part) => part.scrollWidth > part.clientWidth + 1).map((part) => part.textContent);
        return { name: node.querySelector('[role="img"]')!.getAttribute('aria-label')!, words, tips: all('[data-column-tip]'), columns: all('[data-tone]'), card: box(node), cut };
      });
      expect(found.cut, `${found.name}: no name is cut`).toEqual([]);
      for (const column of found.columns) expect(column.right - column.left, `${found.name}: a column can be seen`).toBeGreaterThanOrEqual(5);
      const meet = (a: (typeof found.words)[number], b: (typeof found.words)[number]) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      for (const [place, word] of found.words.entries()) {
        expect(word.left, `${found.name}: ${word.says} starts inside`).toBeGreaterThanOrEqual(found.card.left - 1);
        expect(word.right, `${found.name}: ${word.says} ends inside`).toBeLessThanOrEqual(found.card.right + 1);
        for (const other of found.words.slice(place + 1)) expect(meet(word, other), `${found.name}: ${word.says} is clear of ${other.says}`).toBe(false);
      }
      for (const tip of found.tips) for (const column of found.columns) expect(meet(tip, column), `${found.name}: ${tip.says} covers no column`).toBe(false);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'nothing runs off the side').toBeLessThanOrEqual(width);
  });
}
