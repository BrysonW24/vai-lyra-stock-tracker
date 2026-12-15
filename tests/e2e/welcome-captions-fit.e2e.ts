import { expect, test } from './support';

/**
 * On 0.200.0 at 375px the welcome drawings cut their captions off ("RSI 25 · MACD 30 · PRICE 15 ·
 * TREND" with no "VOL 15"): the drawing is never scaled up, so a line wider than its 200 units ran
 * out of the card. Every line of drawing text must sit inside the drawing, at 12px or more.
 */
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

test('welcome drawings at 375: every label inside its drawing, none under 12px', async ({ page }) => {
  await page.goto('/welcome');
  const roadmap = page.locator('details#goal');
  await expect(roadmap.locator('summary')).toHaveText('Lyra roadmap');
  await expect(roadmap).not.toHaveAttribute('open', '');
  await roadmap.locator('summary').click();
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

for (const width of [320, 390]) {
  test(`welcome at ${width}: the main actions fit and the sample chart is labelled`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.goto('/welcome');
    const welcome = page.getByRole('region', { name: 'Which stocks are bouncing back?' });
    for (const name of ['Set up Lyra', 'Look around first', 'Telegram setup']) {
      const control = welcome.getByText(name, { exact: true });
      await expect(control).toBeInViewport({ ratio: 1 });
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    const chart = page.locator('#why');
    await expect(chart.getByRole('img', { name: 'Stylised momentum recovery chart' })).toBeVisible();
    const mark = chart.locator('[data-mark="example"]').first();
    await expect(mark).toBeInViewport({ ratio: 1 });
    expect(await mark.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    })).toBe(true);
  });
}
