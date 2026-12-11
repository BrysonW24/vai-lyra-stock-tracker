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
