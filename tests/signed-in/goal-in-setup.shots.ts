import type { Page } from '@playwright/test';
import { expect, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * The goal question in setup, for an account that has not set up yet, in Chromium and in WebKit. It is asked after
 * what you own and before alerts, and the bar says Optional. Pictures land in signed-in-pictures/goal-in-setup.
 */
test.use({ hasTouch: true });

/** What a person could not read or press: sideways scroll, and any press area under 44. */
const faults = (page: Page) => page.evaluate(() => {
  const area = (thing: Element, side: 'width' | 'height') => Math.max(thing.getBoundingClientRect()[side], parseFloat(getComputedStyle(thing, '::after')[side]) || 0);
  return {
    sideways: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    small: [...document.querySelectorAll('main button, main a')].filter((thing) => area(thing, 'height') < 43.5).map((thing) => thing.textContent),
  };
});

for (const width of [320, 1280]) {
  test(`setup asks an account about its goal before alerts at ${width}`, async ({ page }, { project }) => {
    await page.setViewportSize({ width, height: 800 });
    await signIn(page, reader('starting-reader@example.test'));
    await page.goto('/onboarding');
    const bar = page.getByRole('progressbar', { name: 'Question' });
    await expect(bar).toBeVisible();
    // Every question before it is skipped. Skip is drawn before it works, so it is pressed until the goal opens.
    await expect(async () => {
      if ((await bar.getAttribute('aria-valuetext')) !== 'Optional') await page.getByRole('button', { name: 'Skip', exact: true }).click({ timeout: 2_000 });
      await expect(bar).toHaveAttribute('aria-valuetext', 'Optional', { timeout: 1_000 });
    }).toPass({ timeout: 60_000 });
    await expect(page.getByRole('heading', { name: /Your goal/ })).toBeVisible();
    // The account is read first: then the boxes, or the words that say it could not be read.
    await expect(page.getByLabel('Target').or(page.getByRole('alert')).first()).toBeVisible();
    expect(await faults(page), `the goal question at ${width}`).toEqual({ sideways: 0, small: [] });
    await page.screenshot({ path: `signed-in-pictures/goal-in-setup/goal-question-${project.name}-${width}.png`, fullPage: true });

    // Skip leaves it for later and goes on to alerts.
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(page.getByRole('heading', { name: /Do you want alerts\?/ })).toBeVisible();
  });
}
