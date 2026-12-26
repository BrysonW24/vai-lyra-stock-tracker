import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, expectNoCrash, started, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * Someone looking around the main site with no account goes through setup on a phone, in Chromium and in WebKit.
 * Pictures land in signed-in-pictures/visitor. This is the one browser build that knows about accounts, so it is
 * the only one where a visitor's screens can be opened.
 */
test.use({ viewport: { width: 375, height: 800 }, hasTouch: true });

/** What a person could not read or press: sideways scroll, and any press area under 44. */
const faults = (page: Page) => page.evaluate(() => {
  const area = (thing: Element, side: 'width' | 'height') => Math.max(thing.getBoundingClientRect()[side], parseFloat(getComputedStyle(thing, '::after')[side]) || 0);
  return {
    sideways: Math.max(0, document.documentElement.scrollWidth - innerWidth),
    small: [...document.querySelectorAll('main button, main a')].filter((thing) => area(thing, 'height') < 43.5).map((thing) => thing.textContent),
  };
});
const NONE = { sideways: 0, small: [] };

for (const width of [320, 375, 430]) {
  test(`a visitor's setup tells the truth at ${width}`, async ({ page }, { project }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.context().addCookies([{ name: 'lyra_demo', value: '1', domain: 'localhost', path: '/' }]);
    const main = page.locator('main').first();
    const shot = async (name: string) => {
      expect(await faults(page), `${name} at ${width}`).toEqual(NONE);
      await page.screenshot({ path: `signed-in-pictures/visitor/${name}-${project.name}-${width}.png` });
    };

    // The first run: two screens, since a goal is kept in an account, and the last says what alerts need.
    await page.goto('/onboarding');
    const says = page.getByRole('progressbar', { name: 'Setup' });
    await expect(page.getByRole('heading', { level: 1, name: 'What do you own?' })).toBeVisible();
    await expect(says).toHaveAttribute('aria-valuetext', '1 of 2');
    await shot('setup-own');
    const typeOne = main.getByRole('button', { name: 'Type a holding', exact: true });
    await started(typeOne);
    await typeOne.click();
    await expect(page.getByRole('heading', { level: 1, name: 'Type a holding' })).toBeVisible();
    await shot('setup-type');
    await main.getByRole('button', { name: 'Skip' }).click();
    await expect(says).toHaveAttribute('aria-valuetext', '2 of 2');
    await expect(main).toContainText('Alerts need an account.');
    await expect(main).not.toContainText('Solo');
    await shot('setup-last');

    // Home's own "Set your goal and risk": someone new is asked about risk, and Home counts it, also after a reload.
    await asReturningVisitor(page);
    await page.goto('/onboarding?beat=profile&only=1');
    for (const name of ["No, I'm new to this", 'Build long-term wealth', 'Starting from scratch', 'Check in now and then', 'Explain things in plain English', 'Not sure yet']) {
      await page.getByRole('button', { name, exact: true }).click();
    }
    await expect(page.getByRole('button', { name: 'Answer 1 more to continue' })).toBeDisabled();
    await page.getByRole('button', { name: 'Conservative', exact: true }).click();
    await expect(page.getByText(/^Conservative: Lyra flags a holding/)).toBeVisible();
    await page.getByRole('button', { name: 'Save answers' }).scrollIntoViewIfNeeded();
    await shot('goal-and-risk');
    await page.getByRole('button', { name: 'Save answers' }).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/);
    // A first visit opens the quick tour over Home, with the setup row already in place under it.
    await page.getByRole('button', { name: 'Skip tour' }).click();
    for (const visit of ['saved', 'reloaded']) {
      if (visit === 'reloaded') await page.reload();
      await expectNoCrash(page);
      await expect(page.getByText('1 of 3 done').first()).toBeVisible();
      await page.screenshot({ path: `signed-in-pictures/visitor/home-${visit}-${project.name}-${width}.png` });
    }
  });
}

for (const width of [320, 375, 1280]) {
  test(`a new account after a look around checks its holdings first at ${width}`, async ({ page }, { project }) => {
    await page.setViewportSize({ width, height: 800 });
    const shot = async (name: string) => {
      expect(await faults(page), `${name} at ${width}`).toEqual(NONE);
      await page.screenshot({ path: `signed-in-pictures/visitor/${name}-${project.name}-${width}.png`, fullPage: true });
    };
    const bar = page.getByRole('progressbar', { name: 'Setup' });

    // Holdings and names kept on this device, and no setup begun. The amounts are made up.
    await page.context().addCookies([{ name: 'lyra_demo', value: '1', domain: 'localhost', path: '/' }]);
    await page.goto('/onboarding');
    await expect(page.getByRole('heading', { level: 1, name: 'What do you own?' })).toBeVisible();
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('lyra.portfolio.holdings', JSON.stringify(['TXN', 'META', 'NVDA', 'MSFT'].map((symbol) => ({ symbol, quantity: 10, averageBuyPrice: 40, purchaseDate: '2026-11-03' }))));
      localStorage.setItem('lyra.watchlist.items', JSON.stringify([{ symbol: 'AMD' }, { symbol: 'AAPL' }]));
    });
    await page.context().clearCookies();
    await signIn(page, reader('starting-reader@example.test'));
    await page.goto('/onboarding');
    await expect(page.getByRole('heading', { level: 1, name: '4 holdings found' })).toBeVisible();
    await expect(page.getByText('From your look around')).toBeVisible();
    await expect(bar).toHaveAttribute('aria-valuetext', '3 of 5');
    const check = page.getByRole('region', { name: 'Are these right?' });
    await expect(check).toBeVisible();
    await expect(check).not.toHaveAttribute('aria-busy', 'true', { timeout: 30_000 });
    await shot('setup-brought');

    // Skip keeps them. Nothing is saved to the account before setup is finished.
    const skip = page.getByRole('button', { name: 'Skip', exact: true });
    await started(skip);
    await skip.click();
    await expect(bar).toHaveAttribute('aria-valuetext', '4 of 5');
    await skip.click();
    await expect(bar).toHaveAttribute('aria-valuetext', '5 of 5');
    await expect(page.getByRole('heading', { level: 1, name: /^Your (4 holdings|line is ready)$/ })).toBeVisible();
    await expect(page.getByText('Not saved yet').first()).toBeVisible();
    await shot('setup-brought-last');
  });
}
