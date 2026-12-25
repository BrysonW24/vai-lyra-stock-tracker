import type { Page } from '@playwright/test';
import { apart, box, fits, whole } from '../e2e/phone-faults/checks';
import { expect, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * The two phone faults of 25 Dec that only the build with accounts draws: Welcome's Telegram row, and the line
 * under My watchlist in Notifications. The rest are in tests/e2e/phone-faults. Run once in each engine.
 */
export function accountPhoneFaults() {
  for (const width of [320, 375, 430]) {
    const shot = (page: Page, engine: string, name: string) => page.screenshot({ path: `signed-in-pictures/phone-faults/${name}-${width}-${engine}.png` });

    test(`Welcome keeps On Telegram clear of its button at ${width}`, async ({ page, browserName }) => {
      await page.setViewportSize({ width, height: 740 });
      await page.goto('/welcome');
      const connect = page.getByRole('link', { name: 'Connect Telegram' });
      await connect.scrollIntoViewIfNeeded();
      const name = page.getByText('On Telegram', { exact: true });
      const [words, button] = [await box(name), await box(connect)];
      expect(await whole(name)).toBe(true);
      expect(apart(words, button)).toBe(true);
      expect(button.x + button.width).toBeLessThanOrEqual(width);
      // Beside the name, or on its own line and filling it.
      const row = await box(connect.locator('xpath=..'));
      expect(button.y < words.y + words.height || Math.abs(button.width - row.width) < 1).toBe(true);
      expect(button.height).toBeGreaterThanOrEqual(44);
      await fits(page, width);
      await shot(page, browserName, 'telegram');
    });

    test(`the muted line under My watchlist is whole at ${width}`, async ({ page, browserName }) => {
      await page.setViewportSize({ width, height: 740 });
      await signIn(page, reader('alerts-reader@example.test'));
      await page.goto('/account/notifications');
      const line = page.getByText('Moves and score rules, not sent yet', { exact: true });
      await line.scrollIntoViewIfNeeded();
      expect(await whole(line)).toBe(true);
      await fits(page, width);
      await shot(page, browserName, 'notifications');
    });
  }
}
