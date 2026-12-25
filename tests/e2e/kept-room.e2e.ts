import { asReturningVisitor, expect, test } from './support';

/** The kit's `KeptRoom` on its frame in the visual library: reading, read, nothing to say and failed are one height. */
for (const width of [320, 375, 430]) {
  test(`a card that waits on a read is one height in every state at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');
    const card = page.locator('section', { has: page.getByRole('heading', { name: 'A card that waits on a read, at one height' }) });
    await expect(card.locator('[data-kept-room]')).toHaveCount(4);
    await expect(card.getByText('Example: reading the prices')).toBeVisible();
    const found = await card.evaluate((frame) =>
      [...frame.querySelectorAll('[data-kept-room]')].map((room) => ({
        height: Math.round(room.getBoundingClientRect().height * 10) / 10,
        grey: room.querySelector('[data-skeleton]')?.getBoundingClientRect().height ?? null,
        seen: getComputedStyle(room.querySelector('[data-room-shape]')!).visibility,
      })),
    );
    expect(new Set(found.map((room) => room.height)).size).toBe(1);
    expect(found[0]!.height).toBeGreaterThan(80);
    // The grey block fills what the line of words leaves.
    expect(found[0]!.grey!).toBeGreaterThan(40);
    expect(found.map((room) => room.seen)).toEqual(['hidden', 'hidden', 'hidden', 'hidden']);
  });
}
