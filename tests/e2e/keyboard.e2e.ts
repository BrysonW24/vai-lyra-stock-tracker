import { asReturningVisitor, expect, test } from './support';
import { contrast, parseColour, type Rgba } from './colour';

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
  // The page hands back the computed colours as written; colour.ts reads them in Node, and throws on a
  // format it does not know, so a ring it cannot read fails instead of passing as black.
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const style = getComputedStyle(el);
    const backdrops: string[] = [];
    for (let node: HTMLElement | null = el; node; node = node.parentElement) backdrops.push(getComputedStyle(node).backgroundColor);
    return { width: parseFloat(style.outlineWidth), style: style.outlineStyle, color: style.outlineColor, backdrops };
  });
  // The first backdrop up the tree that is (near enough) solid; the page is white behind them all.
  const solid = (ring.backdrops as string[]).map(parseColour).find((colour: Rgba) => colour[3] > 0.9);
  const background: Rgba = solid ? [solid[0], solid[1], solid[2], 1] : [255, 255, 255, 1];
  const ringContrast = contrast(parseColour(ring.color), background);
  expect(ring.style).not.toBe('none');
  expect(ring.width).toBeGreaterThanOrEqual(2);
  expect(ringContrast, `ring ${ring.color} on rgb(${background.slice(0, 3).join(', ')})`).toBeGreaterThanOrEqual(3);
});

test('the Explore menu keeps Tab inside, and Escape returns focus to its button', async ({ page }) => {
  // A first visit opens the Quick tour on Home, which would be a second dialog; this test is about Explore.
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
  await page.goto('/');
  const opener = page.locator('button[aria-haspopup="dialog"][aria-expanded]').first();
  // The button is on the page before the app has started on it, and pressed that soon it does nothing: the menu
  // never opened once on GitHub and opened on a second try (run 51767526555). The same wait as tests/signed-in/loop-page.ts.
  await expect.poll(() => opener.evaluate((button) => Object.keys(button).some((key) => key.startsWith('__reactProps')))).toBe(true);
  await opener.focus();
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: /Explore|Research/ });
  await expect(dialog).toBeVisible();
  for (let press = 0; press < 60; press += 1) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => /Explore|Research/.test(document.activeElement?.closest('[role="dialog"]')?.getAttribute('aria-label') ?? ''));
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

for (const width of [375, 1280]) {
  test(`saving an edited holding plan returns focus to its opener at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    // The wide table, and its plan cell, is Full view's: Simple view keeps the list at every width.
    if (width >= 768) await page.context().addCookies([{ name: 'lyra_view', value: 'full', domain: 'localhost', path: '/' }]);
    await page.addInitScript(() => {
      window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40.5 }]));
      window.localStorage.setItem('lyra.holding.plans', JSON.stringify([{ symbol: 'BHP.AX', reason: 'iron ore', level: 40, reviewDate: null }]));
    });
    await page.goto('/portfolio');
    if (width < 768) {
      const details = page.getByRole('button', { name: 'BHP.AX details', exact: true });
      await details.focus();
      await page.keyboard.press('Enter');
      // On a phone the holding opens as its own page, with the keyboard on its name.
      await expect(page.getByRole('heading', { level: 1, name: /BHP/ })).toBeFocused();
    }
    const opener = page.getByRole('button', { name: width < 768 ? 'Edit plan for BHP.AX' : /Open your plan for BHP\.AX/ });
    await opener.focus();
    await page.keyboard.press('Enter');
    const reason = page.getByRole('textbox', { name: 'Why you own it' });
    await expect(reason).toBeFocused();
    await reason.fill('iron ore and copper');
    await page.getByRole('button', { name: 'Save plan' }).click();
    if (width < 768) {
      // The plan is a sheet there, and saving closes it.
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(opener).toBeFocused();
      await page.getByRole('button', { name: 'Back to Portfolio' }).click();
      await expect(page.getByRole('button', { name: 'BHP.AX details', exact: true })).toBeFocused();
      return;
    }
    const plans = page.locator('[data-card="plans"]');
    await expect(plans.getByRole('button', { name: 'Edit plan for BHP.AX' })).toBeFocused();
    await plans.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(opener).toBeFocused();
  });
}

test('on the radar, after the skip link the Tab order stays in the page and reaches a name', async ({ page }) => {
  await page.goto('/radar');
  await page.keyboard.press('Tab'); // skip link
  await page.keyboard.press('Enter');
  // The radar has a back link and five status chips before its first row; the point is that none of
  // those stops is back in the header or the rail, and that a row is reached at all.
  const outside: string[] = [];
  const presses = await tabUntil(
    page,
    async () => {
      const where = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        return { inMain: Boolean(el?.closest('main')), name: Boolean(el?.matches('main li > button')), label: el?.getAttribute('aria-label') ?? el?.textContent?.trim().slice(0, 40) ?? '' };
      });
      if (!where.inMain) outside.push(where.label);
      return where.name;
    },
    40,
  );
  expect(outside, 'stops outside the page after the skip link').toEqual([]);
  expect(presses).toBeLessThanOrEqual(40);
});
