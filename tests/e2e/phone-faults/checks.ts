import type { Locator, Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from '../support';

/**
 * What a phone cut or hid on 25 Dec: a name under its button, a control under 44px, two lines ended by an
 * ellipsis, and model slides too small to read. Run in Chromium and in Safari's engine; each leaves its
 * pictures in import-shots, which CI keeps whether or not the run passes.
 */
const box = async (at: Locator) => (await at.boundingBox())!;
const apart = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
const whole = (line: Locator) => line.evaluate((el) => el.scrollWidth <= el.clientWidth && getComputedStyle(el).textOverflow !== 'ellipsis');
/** No page of these moves sideways. */
const fits = async (page: Page, width: number) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

export function phoneFaults() {
  for (const width of [320, 375, 430]) {
    test.describe(`at ${width}`, () => {
      test.use({ viewport: { width, height: 740 } });
      const shot = (page: Page, engine: string, name: string) => page.screenshot({ path: `import-shots/phone-${name}-${width}-${engine}.png` });

      test('Welcome keeps On Telegram clear of its button', async ({ page, browserName }) => {
        await page.goto('/welcome');
        const connect = page.getByRole('link', { name: 'Connect Telegram' });
        await connect.scrollIntoViewIfNeeded();
        const name = page.getByText('On Telegram', { exact: true });
        const [words, button] = [await box(name), await box(connect)];
        expect(await whole(name)).toBe(true);
        expect(apart(words, button)).toBe(true);
        expect(button.x + button.width).toBeLessThanOrEqual(width);
        expect(button.height).toBeGreaterThanOrEqual(44);
        await fits(page, width);
        await shot(page, browserName, 'telegram');
      });

      test('a model slide opens full size, gets larger and moves in its own box', async ({ page, browserName }) => {
        await page.goto('/welcome');
        const sheet = page.getByRole('dialog', { name: 'Scorecard', exact: true });
        // Pressed again if the page had not taken over from the server's HTML yet.
        await expect(async () => {
          if (!(await sheet.isVisible())) await page.getByRole('button', { name: /^Scorecard/ }).click();
          await expect(sheet).toBeVisible({ timeout: 1000 });
        }).toPass();
        await sheet.getByRole('button', { name: /Open it full size/ }).click();
        const full = page.getByRole('dialog', { name: 'Scorecard, full size' });
        const picture = full.getByRole('img');
        await expect.poll(() => picture.evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
        expect((await box(picture)).width).toBe(1122);
        const pane = full.getByRole('group');
        expect((await box(pane)).width).toBe(width);
        await pane.evaluate((el) => el.scrollTo(300, 200));
        expect(await pane.evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual([300, 200]);
        await shot(page, browserName, 'slide-full');
        await full.getByRole('button', { name: 'Larger' }).click();
        expect((await box(picture)).width).toBe(1683);
        for (let press = 0; press < 5 && (await full.getByRole('button', { name: 'Smaller' }).isEnabled()); press += 1) await full.getByRole('button', { name: 'Smaller' }).click();
        // The whole width in view, less a scroll bar where the engine draws one.
        const least = (await box(picture)).width;
        expect(least).toBeLessThanOrEqual(width);
        expect(least).toBeGreaterThan(width - 20);
        for (const control of ['Smaller', 'Larger', 'Close']) {
          const at = await box(full.getByRole('button', { name: control }));
          expect([at.width, at.height]).toEqual([44, 44]);
        }
        await fits(page, width);
        await shot(page, browserName, 'slide-fit');
        await page.keyboard.press('Escape');
        await expect(full).toHaveCount(0);
        await expect(sheet).toBeVisible();
        await shot(page, browserName, 'slide-sheet');
      });

      test('Start the beginner walkthrough is 44px high', async ({ page, browserName }) => {
        await asReturningVisitor(page);
        await page.goto('/education/path');
        const start = page.getByRole('button', { name: 'Start the beginner walkthrough' });
        await start.scrollIntoViewIfNeeded();
        expect((await box(start)).height).toBeGreaterThanOrEqual(44);
        await fits(page, width);
        await shot(page, browserName, 'learning');
      });

      test('the muted lines on Notifications and Appearance are whole', async ({ page, browserName }) => {
        await asReturningVisitor(page);
        for (const [route, words, name] of [
          ['/account/notifications', 'Moves and score rules, not sent yet', 'notifications'],
          ['/account/appearance', 'Fewer tabs at the bottom, in Simple view', 'appearance'],
        ]) {
          await page.goto(route);
          const line = page.getByText(words, { exact: true });
          await line.scrollIntoViewIfNeeded();
          expect(await whole(line)).toBe(true);
          await fits(page, width);
          await shot(page, browserName, name);
        }
      });
    });
  }
}
