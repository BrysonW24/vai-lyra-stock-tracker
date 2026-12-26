import { asReturningVisitor, expect, test } from './support';

/** The width Set a goal gives its switch on a 320 phone: the page's 16px sides, then the card's line and 16px sides. */
const GOAL_AT_320 = 254;

/**
 * Every word in a switch keeps its room, measured in the visual library. Run in both engines: "A growth rate" ran out
 * of its switch at 320 in Safari's, on Set a goal, whose page needs an account. So its names are also measured at the
 * width that page gives them.
 */
export function switchKeepsRoom() {
  test('a switch keeps room at both sides of every word', async ({ page }) => {
    await asReturningVisitor(page);
    await page.setViewportSize({ width: 320, height: 812 });
    await page.goto('/visual-library');
    for (const [name, width, held] of [
      ...[320, 375, 430].flatMap((wide) => ['Text size', 'Example: long names', 'Example: a long word'].map((each) => [each, wide, null] as const)),
      ['Example: long names', 320, GOAL_AT_320] as const,
    ]) {
      await page.setViewportSize({ width, height: 812 });
      const group = page.getByRole('radiogroup', { name, exact: true });
      await expect(group).toBeVisible();
      if (held !== null) {
        await group.evaluate((node, to) => { node.style.width = `${to}px`; }, held);
        expect((await group.boundingBox())!.width, 'the switch is not at the width under test').toBeCloseTo(held, 0);
      }
      for (const choice of await group.getByRole('radio').all()) {
        // Each in turn, as the chosen one is drawn bolder and so wider.
        await choice.click();
        const wrong = await group.evaluate((node) => {
          const whole = node.getBoundingClientRect();
          return [...node.querySelectorAll('[role="radio"]')].flatMap((radio) => {
            const words = document.createRange();
            words.selectNodeContents(radio);
            const [word, box] = [words.getBoundingClientRect(), radio.getBoundingClientRect()];
            const room = Math.min(word.left - box.left, box.right - word.right, word.top - box.top + 4, box.bottom - word.bottom + 4);
            return [
              ...(room < 5.5 || box.right > whole.right - 3.5 ? [`${radio.textContent}: ${room.toFixed(1)}px of room`] : []),
              ...(Math.min(box.width, box.height) < 43.5 ? [`${radio.textContent}: ${box.width.toFixed(1)} by ${box.height.toFixed(1)} to press`] : []),
              ...(parseFloat(getComputedStyle(radio).fontSize) < 12 ? [`${radio.textContent}: words under 12px`] : []),
            ];
          });
        });
        expect(wrong, `${name} at ${held ?? width}`).toEqual([]);
      }
    }
  });
}
