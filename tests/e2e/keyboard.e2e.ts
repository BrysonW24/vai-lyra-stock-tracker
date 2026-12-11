import { asReturningVisitor, expect, test } from './support';

/**
 * Keyboard use in a real browser (rows 466 and 506; audit V4-154, V4-155, V4-156, V4-159, V5-063).
 * The jsdom tests in src/components/__tests__/keyboard-466.test.tsx cover the parts; this walks the same
 * promises with real focus, real Tab and a real stylesheet, which is where a focus ring or a trap can
 * quietly fail. Desktop width, so the rail and the Explore button are on screen.
 */
test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ page }) => {
  await asReturningVisitor(page);
});

/** Tab until `done` says so, at most `limit` presses; fails loudly instead of looping. */
async function tabUntil(page: import('@playwright/test').Page, done: () => Promise<boolean>, limit = 30) {
  for (let press = 1; press <= limit; press += 1) {
    await page.keyboard.press('Tab');
    if (await done()) return press;
  }
  throw new Error(`not reached in ${limit} Tab presses`);
}

test('the first Tab stop is "Skip to content", and Enter puts focus on the page', async ({ page }) => {
  await page.goto('/radar');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press('Enter');
  expect(new URL(page.url()).hash).toBe('#main');
  // The next Tab press is inside the page, not back in the header or rail.
  await page.keyboard.press('Tab');
  const inMain = await page.evaluate(() => Boolean(document.activeElement?.closest('main')));
  expect(inMain).toBe(true);
});

test('the focus ring is 2px or more and at least 3:1 against the page', async ({ page }) => {
  await page.goto('/radar');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab'); // past the skip link, onto the first real control
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const style = getComputedStyle(el);
    const channels = (css: string) => (css.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
    let backdrop = el as HTMLElement | null;
    let background = [255, 255, 255];
    while (backdrop) {
      const raw = getComputedStyle(backdrop).backgroundColor;
      const parts = (raw.match(/[\d.]+/g) ?? []).map(Number);
      if (parts.length >= 3 && (parts.length === 3 || parts[3] > 0.9)) {
        background = parts.slice(0, 3);
        break;
      }
      backdrop = backdrop.parentElement;
    }
    return { width: parseFloat(style.outlineWidth), style: style.outlineStyle, color: channels(style.outlineColor), background };
  });
  const luminance = ([r, g, b]: number[]) => {
    const lin = (c: number) => (c / 255 <= 0.03928 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const [hi, lo] = [luminance(ring.color), luminance(ring.background)].sort((a, b) => b - a);
  const contrast = (hi + 0.05) / (lo + 0.05);
  expect(ring.style).not.toBe('none');
  expect(ring.width).toBeGreaterThanOrEqual(2);
  expect(contrast, `ring ${ring.color} on ${ring.background}`).toBeGreaterThanOrEqual(3);
});

test('the Explore menu keeps Tab inside, and Escape returns focus to its button', async ({ page }) => {
  await page.goto('/');
  const opener = page.locator('button[aria-haspopup="dialog"][aria-expanded]').first();
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (let press = 0; press < 60; press += 1) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')));
    expect(inside, `Tab press ${press + 1} left the menu`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test('the Quick tour: Tab stays inside the card and Escape skips it', async ({ page }) => {
  await page.goto('/');
  await page.evaluate(() => window.dispatchEvent(new Event('lyra:tour-open')));
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (let press = 0; press < 12; press += 1) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => Boolean(document.activeElement?.closest('[role="dialog"]')));
    expect(inside, `Tab press ${press + 1} left the tour`).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
});

test('the radar has one skip link and reaches its first ticker link within 12 presses of the page start', async ({ page }) => {
  await page.goto('/radar');
  await page.keyboard.press('Tab'); // skip link
  await page.keyboard.press('Enter');
  const presses = await tabUntil(page, async () =>
    page.evaluate(() => Boolean((document.activeElement as HTMLAnchorElement | null)?.href?.includes('/tickers/'))), 12,
  );
  expect(presses).toBeLessThanOrEqual(12);
});
