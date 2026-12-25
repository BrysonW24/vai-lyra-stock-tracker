import { asReturningVisitor, expect, test } from './support';

/**
 * The kit's bars up and down from one line, on their frame in the visual library. EXA rose twice as far as EXB and its
 * figure is longer, which used to leave its own bar less room than the others had. Only a browser can measure that.
 */
for (const width of [320, 375, 1280]) {
  test(`every bar is on one scale whatever the length of its figure at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');
    const list = page.getByRole('list', { name: 'Example: what moved today' });
    await expect(list.getByRole('listitem')).toHaveCount(3);
    const { card, rows } = await list.evaluate((node) => {
      const box = (part: Element) => { const { left, right, width: wide, height } = part.getBoundingClientRect(); return { left, right, wide, height }; };
      return {
        card: box(node),
        rows: [...node.children].map((row) => {
          const bar = row.querySelector('[data-bar]')!;
          return { room: box(bar.parentElement!), bar: box(bar), figure: box(row.lastElementChild!) };
        }),
      };
    });
    for (const row of rows) {
      expect(row.room.left, 'each row starts its bars at the same place').toBeCloseTo(rows[0].room.left, 0);
      expect(row.room.wide, 'and gives them the same room').toBeCloseTo(rows[0].room.wide, 0);
      expect(row.figure.height, 'a figure keeps to one line').toBeLessThan(28);
      expect(row.figure.right, 'inside the card').toBeLessThanOrEqual(card.right + 0.5);
    }
    expect(rows[0].bar.wide / rows[1].bar.wide, 'a rise twice the size is twice as long').toBeCloseTo(2, 1);
  });
}
