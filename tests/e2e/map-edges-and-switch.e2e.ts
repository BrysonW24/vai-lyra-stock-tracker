import { asReturningVisitor, expect, test } from './support';

/** Two kit pieces measured in the visual library: the heat map's edges, and the room round a switch's words. */

/** How far two colours stand apart, 1 to 21, as WCAG works it out. */
function apart(one: number[], two: number[]): number {
  const light = (colour: number[]) => {
    const [r, g, b] = colour.map((part) => (part / 255 <= 0.03928 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const [high, low] = [light(one), light(two)].sort((a, b) => b - a);
  return (high! + 0.05) / (low! + 0.05);
}
const parts = (colour: string) => (colour.match(/[\d.]+/g) ?? []).map(Number);
/** What the eye meets: a see-through colour laid over the one behind it. */
const over = ([r, g, b, alpha = 1]: number[], behind: number[]) => [r!, g!, b!].map((part, i) => part * alpha + behind[i]! * (1 - alpha));

for (const theme of ['light', 'dark'] as const) {
  test(`every block on the heat map has a clear edge in ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await asReturningVisitor(page);
    if (theme === 'dark') await page.addInitScript(() => localStorage.setItem('lyra-theme', 'dark'));
    await page.goto('/visual-library');
    const map = page.getByRole('list', { name: 'Example heat map' });
    await expect(map).toBeVisible();
    expect(await page.locator('html').getAttribute('data-theme'), 'the theme under test is not the one drawn').toBe(theme === 'dark' ? null : 'light');
    const blocks = await map.locator('[data-heat-tile]').evaluateAll((tiles) => tiles.map((tile) => {
      const drawn = getComputedStyle(tile.firstElementChild!);
      return { name: tile.getAttribute('data-heat-tile'), shade: tile.getAttribute('data-shade')!, fill: drawn.backgroundColor, gap: drawn.borderTopColor, shadow: drawn.boxShadow };
    }));
    // A quiet day is the case that was hard to see, so the example must hold one of each.
    for (const shade of ['up', 'down']) expect(blocks.map((block) => block.shade)).toContain(shade);
    for (const { name, shade, fill, gap, shadow } of blocks) {
      const card = parts(gap);
      const inside = over(parts(fill), card);
      if (shade.endsWith('strong')) {
        expect(apart(inside, card), `${name}: a solid block against the card`).toBeGreaterThanOrEqual(3);
        continue;
      }
      // The one shadow with a width is the line. An empty one is see-through.
      const line = (shadow.match(/rgba?\([^)]+\)[^,]*/g) ?? []).find((each) => /\b1px\b/.test(each));
      expect(line, `${name}: no line is drawn round it`).toBeDefined();
      const edge = over(parts(line!.match(/rgba?\([^)]+\)/)![0]), inside);
      expect(apart(edge, card), `${name}: its edge against the card`).toBeGreaterThanOrEqual(3);
      expect(apart(edge, inside), `${name}: its edge against its own fill`).toBeGreaterThanOrEqual(3);
    }
  });
}

test('a switch keeps room at both sides of every word', async ({ page }) => {
  await asReturningVisitor(page);
  await page.setViewportSize({ width: 320, height: 812 });
  await page.goto('/visual-library');
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 812 });
    for (const name of ['Text size', 'Example: long names', 'Example: a long word']) {
      const group = page.getByRole('radiogroup', { name, exact: true });
      await expect(group).toBeVisible();
      for (const choice of await group.getByRole('radio').all()) {
        // Each in turn, as the chosen one is drawn bolder and so wider.
        await choice.click();
        const tight = await group.evaluate((node) => {
          const whole = node.getBoundingClientRect();
          return [...node.querySelectorAll('[role="radio"]')].flatMap((radio) => {
            const words = document.createRange();
            words.selectNodeContents(radio);
            const [word, box] = [words.getBoundingClientRect(), radio.getBoundingClientRect()];
            const room = Math.min(word.left - box.left, box.right - word.right, word.top - box.top + 4, box.bottom - word.bottom + 4);
            return room < 5.5 || box.right > whole.right - 3.5 ? [`${radio.textContent}: ${room.toFixed(1)}px`] : [];
          });
        });
        expect(tight, `${name} at ${width}`).toEqual([]);
      }
    }
  }
});
