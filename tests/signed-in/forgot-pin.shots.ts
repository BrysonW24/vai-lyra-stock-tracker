import type { Page } from '@playwright/test';
import { expect, expectNoCrash, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * Forgot your PIN (auth-forgot-pin-b-v3.html), in the build that knows about accounts, in Chromium and in WebKit.
 * The account service here is the stand-in: it answers a request for a link, a new PIN and a sign-out with an
 * empty yes, so every step can be walked. No email is sent and nobody here is real.
 * Pictures land in signed-in-pictures/forgot-pin.
 */
const SAM = 'sam@example.test';

/** What a person could not read or press: sideways scroll, and any press area under 44. */
const faults = (page: Page) => page.evaluate(() => {
  const area = (thing: Element, side: 'width' | 'height') => Math.max(thing.getBoundingClientRect()[side], parseFloat(getComputedStyle(thing, '::after')[side]) || 0);
  return {
    sideways: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    small: [...document.querySelectorAll('main button, main a, main input')].filter((thing) => area(thing, 'height') < 43.5).map((thing) => thing.textContent || thing.getAttribute('name')),
  };
});
const NONE = { sideways: 0, small: [] };

for (const width of [320, 375, 1280]) {
  for (const theme of ['light', 'dark'] as const) {
    test(`forgot your PIN, from sign in to a new PIN, at ${width} in ${theme}`, async ({ page }, { project }) => {
      await page.setViewportSize({ width, height: width < 700 ? 812 : 900 });
      await page.addInitScript((chosen) => window.localStorage.setItem('lyra-theme', chosen), theme);
      const shot = async (name: string) => {
        await expectNoCrash(page);
        expect(await faults(page), `${name} at ${width}`).toEqual(NONE);
        await page.screenshot({ path: `signed-in-pictures/forgot-pin/${name}-${project.name}-${width}-${theme}.png` });
      };

      // Sign in has the link, and the email typed goes with the reader, not in the address.
      await page.goto('/auth/login');
      await page.getByLabel('Email').fill(SAM);
      await shot('1-sign-in');
      await page.getByRole('link', { name: 'Forgot your PIN?' }).click();
      await expect(page).toHaveURL(/\/auth\/forgot-pin$/);
      await expect(page.getByLabel('Email')).toHaveValue(SAM);
      await expect(page.getByRole('progressbar', { name: 'Forgot your PIN' })).toHaveAttribute('aria-valuetext', '1 of 3');
      await shot('2-ask');

      // Step 2 reads the same for any email.
      await page.getByRole('button', { name: 'Email me a link' }).click();
      await expect(page.getByText('Check your email')).toBeVisible();
      await expect(page.getByText(`Sent to ${SAM}`)).toBeVisible();
      await expect(page.getByRole('progressbar', { name: 'Forgot your PIN' })).toHaveAttribute('aria-valuetext', '2 of 3');
      await shot('3-sent');

      // The new PIN page without the link opened here: it says so and takes no PIN.
      await page.goto('/auth/new-pin');
      await expect(page.getByText('That link did not work')).toBeVisible();
      await expect(page.getByLabel(/^New PIN/)).toHaveCount(0);
      await shot('9-link-failed');

      // The link opened here: signed in, and the page open.
      await signIn(page, reader('alerts-reader@example.test'));
      await page.context().addCookies([{ name: 'lyra_new_pin', value: '1', domain: 'localhost', path: '/auth' }]);
      await page.goto('/auth/new-pin');
      await expect(page.getByRole('progressbar', { name: 'Forgot your PIN' })).toHaveAttribute('aria-valuetext', '3 of 3');
      // One real field drawn as six boxes: typing fills them from the left, and a paste of all six lands whole.
      const newPin = page.getByLabel('New PIN');
      await newPin.click();
      await page.keyboard.type('2468');
      await expect(page.locator('[data-pin-boxes]').first().locator('[data-pin-box="filled"]')).toHaveCount(4);
      const boxes = await page.locator('[data-pin-boxes]').first().locator('[data-pin-box]').evaluateAll((all) => all.map((box) => box.getBoundingClientRect()).map(({ width, height }) => ({ width: Math.round(width), height: Math.round(height) })));
      expect(boxes).toHaveLength(6);
      for (const box of boxes) expect(box, `a PIN box at ${width}`).toMatchObject({ height: 52 });
      expect(Math.min(...boxes.map((box) => box.width)), `the narrowest PIN box at ${width}`).toBeGreaterThanOrEqual(32);
      await shot('4-new-pin');
      await page.keyboard.press('Backspace');
      await expect(page.locator('[data-pin-boxes]').first().locator('[data-pin-box="filled"]')).toHaveCount(3);
      // A PIN arriving all at once with a space in it, as a paste would: all six digits are kept.
      await newPin.fill('');
      await newPin.click();
      await page.keyboard.insertText('246 810');
      await expect(page.locator('[data-pin-boxes]').first().locator('[data-pin-box="filled"]')).toHaveCount(6);
      await expect(newPin).toHaveValue('246810');

      // Typed twice: a different second PIN saves nothing.
      await page.getByLabel(/^New PIN/).fill('246810');
      await page.getByLabel('Type it again').fill('246811');
      await page.getByRole('button', { name: 'Save PIN' }).click();
      await expect(page.getByText('The two PINs are not the same.')).toBeVisible();
      await shot('4-not-the-same');

      await page.getByLabel('Type it again').fill('246810');
      await page.getByRole('button', { name: 'Save PIN' }).click();
      await expect(page.getByText('Your PIN is changed')).toBeVisible();
      await expect(page.getByText('Still signed in')).toBeVisible();
      await shot('5-done');

      // Other devices are signed out only when asked.
      await page.getByRole('button', { name: 'Sign out other devices' }).click();
      await expect(page.getByText('Signed out', { exact: true })).toBeVisible();
      await shot('5-others-out');

      // The page is closed once the PIN is saved.
      await page.goto('/auth/new-pin');
      await expect(page.getByText('That link did not work')).toBeVisible();
    });
  }
}
