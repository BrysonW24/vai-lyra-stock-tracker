import { contrast, parseColour } from './colour';
import { asReturningVisitor, expect, test } from './support';

/**
 * Board row 350: on Home in light the idle "Setup" and "Intel" tab labels on the chart panels read
 * 2.27:1 and 2.36:1 (the colour at 55% on white). Measured here in a real browser, in light (the
 * theme the app serves) and again in dark, where the 55% must be unchanged.
 */
test.use({ viewport: { width: 1280, height: 900 } });

test('idle panel tab labels: 4.5:1 or more in light, and still 55% in dark', async ({ page }) => {
  await asReturningVisitor(page);
  await page.context().addCookies([{ name: 'lyra_view', value: 'full', domain: 'localhost', path: '/' }]);
  // A first visit opens the product tour, a full-screen sheet that sits over Home. Mark it seen, the
  // way the app itself does when the tour is closed (ProductTour.tsx, SEEN_KEY), so the click below
  // reaches the board.
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
  // The holdings card is a Home widget that is off until the reader adds it (0.311.0). Save it as
  // on, the way Customise does, so the card this test measures is on the page.
  await page.addInitScript(() =>
    window.localStorage.setItem('lyra.commandLayout.v2', JSON.stringify({ order: ['holdings'], hidden: [], seen: ['holdings'] })),
  );
  // The card lists only what the reader holds; with nothing saved it is the empty "Add what you own"
  // card, which has no tabs. Save one holding the demo scan scores, so its opened row draws them.
  await page.addInitScript(() =>
    window.localStorage.setItem('lyra.portfolio.holdings', JSON.stringify([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100 }])),
  );
  await page.goto('/');

  // The card's rows start closed: the Chart / Setup / News tabs sit inside an opened row, so open one.
  await page.getByRole('button', { name: / details$/ }).first().click();

  const idle = page.locator('button[aria-pressed="false"]').filter({ hasText: /^(Chart|Setup|News)$/ });
  await expect(idle.first()).toBeVisible();
  // The tabs fade between colours. Read where the fade ends, not a frame part-way through it.
  await page.addStyleTag({ content: '*, *::before, *::after { transition: none !important; }' });

  // The page hands back each computed colour as written; colour.ts reads it, and throws on a format
  // it does not know, so a colour it cannot read fails the check instead of passing as black.
  const read = async () =>
    (
      await idle.evaluateAll((buttons) =>
        buttons.map((button: Element) => {
          const style = getComputedStyle(button);
          return { label: (button.textContent ?? '').trim(), text: style.color, back: style.backgroundColor };
        }),
      )
    ).map(({ label, text, back }) => ({ label, text: parseColour(text), back: parseColour(back) }));

  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
  const light = await read();
  expect(light.length).toBeGreaterThan(0);
  for (const tab of light) {
    expect(tab.back[3], `${tab.label}: the tab has a solid fill to measure against`).toBe(1);
    expect(contrast(tab.text, tab.back), `${tab.label} in light`).toBeGreaterThanOrEqual(4.5);
  }

  // Dark is the page with no data-theme, which is how the app itself switches (lib/theme).
  await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
  const dark = await read();
  for (const tab of dark) expect(tab.text[3], `${tab.label} in dark is the full colour, not a faded one`).toBeCloseTo(1, 2);
});
