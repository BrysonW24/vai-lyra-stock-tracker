import { expect, test } from './support';

test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

test('the compact setup switch has a 44px touch target and turns on from its outer edge', async ({ page }) => {
  await page.goto('/onboarding?beat=capital&only=1', { waitUntil: 'domcontentloaded' });
  const toggle = page.getByRole('switch', { name: 'Enable portfolio simulations' });
  const amount = page.getByRole('textbox', { name: 'Default trade amount' });
  // The money question is two steps; the switch is on the second.
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(toggle).toBeVisible();
  if (await toggle.getAttribute('aria-checked') === 'true') await toggle.tap();
  await expect(toggle).toHaveAttribute('aria-checked', 'false');
  await expect(amount).toBeHidden();
  await toggle.scrollIntoViewIfNeeded();

  const target = await toggle.evaluate((button) => {
    const bounds = button.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2;
    const y = bounds.top + bounds.height / 2;
    // Sample the centre of every pixel in a 44 by 44 square, including the
    // invisible area above and below the switch's drawn track.
    const size = 44;
    let missed = 0;
    for (let row = 0; row < size; row += 1) {
      for (let col = 0; col < size; col += 1) {
        const hit = document.elementFromPoint(x - size / 2 + col + 0.5, y - size / 2 + row + 0.5);
        if (!hit || !button.contains(hit)) missed += 1;
      }
    }
    return { coarse: matchMedia('(pointer: coarse)').matches, missed, buttonHeight: bounds.height, trackHeight: button.firstElementChild?.getBoundingClientRect().height, x, top: y - 21 };
  });
  expect(target.coarse).toBe(true);
  expect(target.buttonHeight).toBeGreaterThanOrEqual(44);
  expect(target.trackHeight).toBe(28);
  expect(target.missed).toBe(0);
  await page.touchscreen.tap(target.x, target.top);
  await expect(toggle).toHaveAttribute('aria-checked', 'true');
  await expect(amount).toBeVisible();
});
