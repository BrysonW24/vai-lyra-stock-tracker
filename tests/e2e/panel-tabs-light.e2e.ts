import { asReturningVisitor, expect, test } from './support';

/**
 * Board row 350: on Home in light the idle "Setup" and "Intel" tab labels on the chart panels read
 * 2.27:1 and 2.36:1 (the colour at 55% on white). Measured here in a real browser, in light (the
 * theme the app serves) and again in dark, where the 55% must be unchanged.
 */
test.use({ viewport: { width: 1280, height: 900 } });

type Rgba = [number, number, number, number];

/** WCAG contrast of `text` painted over an opaque `back`. */
function contrast(text: Rgba, back: Rgba): number {
  const over = [0, 1, 2].map((i) => text[i] * text[3] + back[i] * (1 - text[3]));
  const luminance = (rgb: number[]) => {
    const [r, g, b] = rgb.map((value) => {
      const channel = value / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const [light, dark] = [luminance(over), luminance(back.slice(0, 3))].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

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

  const read = () =>
    idle.evaluateAll((buttons) => {
      const parse = (colour: string): [number, number, number, number] => {
        const parts = (colour.match(/[\d.]+/g) ?? []).map(Number);
        return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
      };
      return buttons.map((button: Element) => {
        const style = getComputedStyle(button);
        return { label: (button.textContent ?? '').trim(), text: parse(style.color), back: parse(style.backgroundColor) };
      });
    });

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
