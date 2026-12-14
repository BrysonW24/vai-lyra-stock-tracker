import { asReturningVisitor, expect, test } from './support';

/**
 * Craft (lyra-ux/PATTERNS.md "Craft"): reduced motion is handled once, in lyra-craft.css. Measured in
 * a real browser on the visual library page, because only a browser applies the stylesheet.
 */
const moveOf = (selector: string) => (page: import('@playwright/test').Page) =>
  page.locator(selector).first().evaluate((node) => getComputedStyle(node).getPropertyValue('--lyra-move').trim());

test('movement is on by default, and the three speeds and two curves are set', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/visual-library');
  const section = page.getByRole('region', { name: 'Motion and sound' });
  await expect(section).toBeVisible();
  expect(await moveOf('html')(page)).toBe('1');
  const tokens = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    return ['--lyra-dur-fast', '--lyra-dur', '--lyra-dur-slow', '--lyra-ease', '--lyra-ease-spring'].map((name) => style.getPropertyValue(name).trim());
  });
  expect(tokens.slice(0, 3)).toEqual(['120ms', '200ms', '400ms']);
  expect(tokens[3]).toContain('cubic-bezier');
  expect(tokens[4]).toContain('cubic-bezier');
});

test('a phone set to reduce motion gets no movement anywhere, and the skeleton stops shining', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await asReturningVisitor(page);
  await page.goto('/visual-library');
  await expect(page.getByRole('region', { name: 'Motion and sound' })).toBeVisible();
  expect(await moveOf('html')(page)).toBe('0');
  await page.getByRole('button', { name: 'Replay Skeleton' }).click();
  const shine = await page.locator('.lyra-skeleton').first().evaluate((node) => getComputedStyle(node, '::after').animationName);
  expect(shine).toBe('none');
  // The mark still answers, without moving: thinking becomes a slow fade of the arrow.
  await page.getByRole('button', { name: 'thinking' }).click();
  const mark = page.getByRole('img', { name: 'Lyra' }).first();
  expect(await mark.evaluate((node) => getComputedStyle(node).animationName)).toBe('none');
});

test('the preview switch reduces motion in its own section only', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/visual-library');
  await page.getByRole('radio', { name: 'Reduced motion' }).click();
  expect(await moveOf('section[data-lyra-motion="reduce"]')(page)).toBe('0');
  expect(await moveOf('html')(page)).toBe('1');
});

test('the sheet arrives and can be closed at once', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/visual-library');
  await page.getByRole('button', { name: 'Open the sheet' }).click();
  const sheet = page.getByRole('dialog', { name: 'Log a trade' });
  await expect(sheet).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
});
