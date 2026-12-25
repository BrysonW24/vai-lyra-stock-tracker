import { asReturningVisitor, expect, test } from './support';

/**
 * The kit's tall theme map on three sets of uneven counts, on its frame in the visual library. Only a browser can say
 * whether a name fits its block. Home's own five are measured by the Charts pictures (tests/signed-in/charts.shots.ts).
 */
for (const width of [320, 375, 430]) {
  test(`every theme's name and move fit their block, which can be pressed, at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');
    const card = page.locator('section', { has: page.getByRole('heading', { name: 'Theme maps on a phone, with uneven counts' }) });
    await expect(card.locator('[data-theme-block]')).toHaveCount(16);
    const blocks = await card.evaluate((frame) =>
      [...frame.querySelectorAll('[data-theme-block]')].map((block) => {
        const link = block.querySelector('a')!;
        const name = link.querySelector('b')!;
        const [box, move] = [link.getBoundingClientRect(), link.querySelector('span')!.getBoundingClientRect()];
        return { name: name.textContent, width: box.width, height: box.height, nameCut: name.scrollWidth > name.clientWidth, moveCut: move.right > box.right + 0.5 || move.bottom > box.bottom + 0.5 };
      }),
    );
    expect(blocks.filter((block) => block.nameCut || block.moveCut || block.width < 44 || block.height < 43.5)).toEqual([]);
  });
}
