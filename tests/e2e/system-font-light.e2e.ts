import { expect, test } from '@playwright/test';

/**
 * Apple's system face and light by default (founder, December 2026). Reads what the browser computed,
 * on a device set to dark, so a fallback to the device setting would show.
 */
test.use({ colorScheme: 'dark' });

const SYSTEM = /^-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", system-ui/;

test('a first visit is light from first paint, in the system face, figures included', async ({ page }) => {
  // What the page looked like when its body first appeared, before React ran.
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.body) return;
      (window as unknown as { firstTheme: string | null }).firstTheme = document.documentElement.getAttribute('data-theme');
      observer.disconnect();
    }).observe(document, { childList: true, subtree: true });
  });
  await page.goto('/radar');
  expect(await page.evaluate(() => (window as unknown as { firstTheme: string | null }).firstTheme)).toBe('light');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

  const family = (selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontFamily);
  expect(await family('body')).toMatch(SYSTEM);
  // The phone layout replaces the desktop illustration with a visible chart.
  const figure = page.locator('main [class*="font-mono"]').filter({ visible: true, hasText: /\d/ }).first();
  await expect(figure).toBeVisible();
  const style = await figure.evaluate((el) => ({ family: getComputedStyle(el).fontFamily, numeric: getComputedStyle(el).fontVariantNumeric }));
  expect(style.family).toMatch(SYSTEM);
  expect(style.numeric).toContain('tabular-nums');
});

test('a saved dark choice stays dark', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('lyra-theme', 'dark'));
  await page.goto('/radar');
  await expect(page.locator('body')).toBeVisible();
  expect(await page.locator('html').getAttribute('data-theme')).toBeNull();
});

test('code blocks keep monospace', async ({ page }) => {
  await page.goto('/transparency/rules');
  const pre = page.locator('pre').first();
  await expect(pre).toBeAttached();
  expect(await pre.evaluate((el) => getComputedStyle(el).fontFamily)).toContain('monospace');
});
