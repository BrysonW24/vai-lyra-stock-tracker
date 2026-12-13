import { expect, test } from './support';

/**
 * On 0.200.0 at 375px the welcome drawings cut their captions off ("RSI 25 · MACD 30 · PRICE 15 ·
 * TREND" with no "VOL 15"): the drawing is never scaled up, so a line wider than its 200 units ran
 * out of the card. Every line of drawing text must sit inside the drawing, at 12px or more.
 */
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

test('welcome drawings at 375: every label inside its drawing, none under 12px', async ({ page }) => {
  await page.goto('/welcome');
  await expect(page.getByText('From signal to', { exact: false }).first()).toBeVisible();
  const problems = await page.evaluate(() => {
    const out: string[] = [];
    for (const svg of Array.from(document.querySelectorAll('svg')).filter((s) => s.querySelector('text'))) {
      const box = svg.getBoundingClientRect();
      const matrix = svg.getScreenCTM();
      const view = svg.viewBox.baseVal;
      if (!matrix || !view || view.width === 0) continue;
      const left = matrix.e + view.x * matrix.a;
      const right = left + view.width * matrix.a;
      const lines = Array.from(svg.querySelectorAll('text')).flatMap((text) =>
        text.querySelector('tspan') ? Array.from(text.querySelectorAll('tspan')) : [text],
      );
      for (const line of lines) {
        const rect = line.getBoundingClientRect();
        if (rect.width === 0) continue;
        const painted = parseFloat(getComputedStyle(line).fontSize) * matrix.a;
        const label = (line.textContent ?? '').trim();
        if (painted < 11.95) out.push(`${label}: ${painted.toFixed(1)}px`);
        if (rect.left < left - 1 || rect.right > right + 1 || rect.bottom > box.bottom + 1) {
          out.push(`${label}: ${Math.round(rect.left)}-${Math.round(rect.right)} outside ${Math.round(left)}-${Math.round(right)}`);
        }
      }
    }
    return out;
  });
  expect(problems).toEqual([]);
});

test('welcome at 375: the first hero button takes the full row', async ({ page }) => {
  await page.goto('/welcome');
  const row = page.getByRole('button', { name: 'Look around first' }).locator('..');
  const first = row.locator(':scope > *').first();
  const widths = await Promise.all([row, first].map(async (el) => (await el.boundingBox())!.width));
  expect(widths[1]).toBeGreaterThanOrEqual(widths[0] - 1);
});

for (const width of [320, 1280]) {
  test(`welcome at ${width}: nothing covers the Example mark or the card 4 lines`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.goto('/welcome');
    const card = page.locator('.ug-goal', { hasText: 'Watchlist · stored on device' });
    await card.scrollIntoViewIfNeeded();
    // The lines slide in from the left; measure them where they come to rest.
    await page.addStyleTag({ content: '.ug-notif { animation: none !important; opacity: 1 !important; transform: none !important; }' });
    const covered = await page.evaluate(() => {
      const over = (a: Element, b: Element) => {
        const x = a.getBoundingClientRect();
        const y = b.getBoundingClientRect();
        return x.width > 0 && y.width > 0 && x.left < y.right && x.right > y.left && x.top < y.bottom && x.bottom > y.top;
      };
      const out: string[] = [];
      const panel = document.querySelector('[aria-label="Stylised momentum recovery chart"]')!.parentElement!;
      const mark = panel.querySelector('[data-mark="example"]')!;
      for (const chip of Array.from(panel.parentElement!.children)) {
        // Only the floating stat chips carry words; the soft glow behind the panel does not count.
        if (chip !== panel && chip.textContent && getComputedStyle(chip).position === 'absolute' && over(chip, mark)) {
          out.push(`${chip.textContent} over Example`);
        }
      }
      for (const goal of Array.from(document.querySelectorAll('.ug-goal'))) {
        const hint = goal.querySelector('.ug-front .ug-hint') ?? goal.querySelector('.ug-hint');
        for (const line of Array.from(goal.querySelectorAll('.ug-notif span:last-child'))) {
          if (hint && over(hint, line)) out.push(`${hint.textContent} over ${line.textContent}`);
        }
      }
      return out;
    });
    expect(covered).toEqual([]);
  });
}
