import { expect, test } from './support';

/**
 * On 0.200.0 at 375px the welcome drawings cut their captions off ("RSI 25 · MACD 30 · PRICE 15 ·
 * TREND" with no "VOL 15"): the drawing is never scaled up, so a line wider than its 200 units ran
 * out of the card. Every line of drawing text must sit inside the drawing, at 12px or more.
 *
 * The page was redrawn on 21 Dec (welcome.html): the closed "Lyra roadmap" row became the six levels
 * of "Self-driving stock research", open on the page, and the sample chart became the example chat in
 * "Ask Lyra". The checks are the same ones, pointed at the new drawings, and the label check now also
 * reads every word in every section, not only the words inside a drawing.
 */
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

test('welcome drawings at 375: every label inside its drawing, none under 12px', async ({ page }) => {
  await page.goto('/welcome');
  // The roadmap is on the page itself: six levels, each one tap from its status and its words.
  const levels = page.getByRole('region', { name: 'Self-driving stock research' });
  await expect(levels.getByRole('button')).toHaveCount(6);
  await expect(page.getByRole('heading', { name: 'Two ways in' })).toBeAttached();
  const problems = await page.evaluate(() => {
    const out: string[] = [];
    for (const svg of Array.from(document.querySelectorAll('svg')).filter((s) => s.querySelector('text'))) {
      const box = svg.getBoundingClientRect();
      const matrix = svg.getScreenCTM();
      const view = svg.viewBox.baseVal;
      if (!matrix || !view || view.width === 0 || box.width === 0) continue;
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
    // The new sections are drawn in HTML: every word a reader can see is 12px or more and inside the
    // screen, unless it sits in a strip made to be swiped sideways.
    const swiped = (el: Element): boolean => {
      for (let node = el.parentElement; node; node = node.parentElement) {
        const overflow = getComputedStyle(node).overflowX;
        if ((overflow === 'auto' || overflow === 'scroll') && node.scrollWidth > node.clientWidth + 1) return true;
      }
      return false;
    };
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('main section *'))) {
      if (el.closest('svg')) continue;
      const words = Array.from(el.childNodes).filter((node) => node.nodeType === 3).map((node) => node.textContent ?? '').join('').trim();
      if (!words) continue;
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      if (rect.width <= 1 || rect.height <= 1 || style.visibility === 'hidden') continue;
      const size = parseFloat(style.fontSize);
      if (size < 11.95) out.push(`${words}: ${size.toFixed(1)}px`);
      if (!swiped(el) && (rect.left < -1 || rect.right > window.innerWidth + 1)) {
        out.push(`${words}: ${Math.round(rect.left)}-${Math.round(rect.right)} outside 0-${window.innerWidth}`);
      }
    }
    return out;
  });
  expect(problems).toEqual([]);

  // One tap deeper: a level opens its status and its words, and trading is off.
  await levels.getByRole('button', { name: /Trades for you/ }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText('Off');
});

for (const width of [320, 390]) {
  test(`welcome at ${width}: the main actions fit and the example chat is labelled`, async ({ page }) => {
    await page.setViewportSize({ width, height: 812 });
    await page.goto('/welcome');
    const welcome = page.getByRole('region', { name: 'Which stocks are bouncing back?' });
    // A guest's way in is on the first screen: "Look around", as welcome.html draws it.
    for (const name of ['Set up Lyra', 'Look around', 'Privacy and alerts in Solo']) {
      const control = welcome.getByText(name, { exact: true });
      await expect(control).toBeInViewport({ ratio: 1 });
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    const ask = page.getByRole('region', { name: 'Ask Lyra' });
    await expect(ask.getByRole('img', { name: /^An example chat/ })).toBeAttached();
    const mark = ask.locator('[data-mark="example"]').first();
    await mark.scrollIntoViewIfNeeded();
    await expect(mark).toBeInViewport({ ratio: 1 });
    expect(await mark.evaluate((el) => {
      const box = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
    })).toBe(true);
  });
}
