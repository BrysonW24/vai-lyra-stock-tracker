import { asReturningVisitor, expect, expectNoCrash, test } from './support';

/** Every state of "Every Strong idea, against the fund", with made-up figures: nothing is cut, runs off its card or is too small to press. */
for (const [width, theme] of [[320, 'light'], [320, 'dark'], [375, 'light'], [430, 'dark'], [1280, 'light'], [1280, 'dark']] as const) {
  test(`the ideas card fits at ${width} in ${theme}`, async ({ page, problems }) => {
    await page.setViewportSize({ width, height: 900 });
    if (theme === 'dark') await page.addInitScript(() => localStorage.setItem('lyra-theme', 'dark'));
    await asReturningVisitor(page);
    await page.goto('/visual-library/picks-proof');
    await expectNoCrash(page);
    await expect(page.locator('[data-proof-state]')).toHaveCount(9);

    const faults = await page.evaluate((floor) => {
      const found: string[] = [];
      const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
      if (over > 0) found.push(`the page scrolls sideways by ${over}px`);
      for (const state of document.querySelectorAll<HTMLElement>('[data-proof-state]')) {
        const edge = state.getBoundingClientRect();
        for (const part of state.querySelectorAll<HTMLElement>('p, span, b, button')) {
          const box = part.getBoundingClientRect();
          if (box.width && box.right > edge.right + 1) found.push(`${state.dataset.proofState}: ${part.textContent} runs off its card`);
          if (box.height && part.matches('button') && box.height < floor) found.push(`${state.dataset.proofState}: ${part.textContent} is ${box.height}px high`);
        }
        const days = [...state.querySelectorAll('[data-idea-days] > span')].map((day) => day.getBoundingClientRect()).filter((box) => box.width);
        days.slice(1).forEach((box, i) => { if (box.left < days[i]!.right + 4) found.push(`${state.dataset.proofState}: two days under the bars meet`); });
      }
      return found;
    }, width < 700 ? 44 : 24);
    expect(faults).toEqual([]);

    // A press near either end still keeps the label inside the picture.
    const plot = page.locator('[data-proof-state="early"] [role="img"]');
    const box = (await plot.boundingBox())!;
    for (const x of [2, box.width / 2, box.width - 2]) {
      await plot.click({ position: { x, y: box.height / 2 } });
      const label = (await plot.locator('[data-idea-label] > span:nth-child(2)').boundingBox())!;
      expect(label.x).toBeGreaterThanOrEqual(box.x - 1);
      expect(label.x + label.width).toBeLessThanOrEqual(box.x + box.width + 1);
    }
    expect(problems).toEqual([]);
  });
}
