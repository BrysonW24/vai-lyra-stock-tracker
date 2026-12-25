import { asReturningVisitor, expect, test } from './support';

/** The kit's parts for the charts and the pane (kit-charts-lyra-draw-1-v3.html), measured in the visual library. */
// 360 is where the words of a tight table used to grow back to 14px while the room had not.
for (const width of [320, 360, 375, 430]) {
  test(`four spans, a picked row, a chart in true pixels and the trail fit at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');

    const table = page.getByRole('table', { name: 'Example: four spans side by side' });
    await expect(table).toBeVisible();
    expect(await table.evaluate((node) => node.parentElement!.scrollWidth - node.parentElement!.clientWidth), 'four spans show at once').toBeLessThanOrEqual(0);

    const card = page.getByRole('region', { name: 'Example list with a picked row' });
    const edges = await card.evaluate((node) => {
      const [outer, row] = [node, node.querySelector('[data-picked]')!].map((part) => part.getBoundingClientRect()) as [DOMRect, DOMRect];
      return { left: row.left - outer.left, right: outer.right - row.right };
    });
    // The card's own border is 1px at most.
    for (const edge of [edges.left, edges.right]) {
      expect(edge, 'the tint reaches the card and never leaves it').toBeGreaterThanOrEqual(-0.5);
      expect(edge).toBeLessThanOrEqual(1.5);
    }

    const chart = page.getByRole('img', { name: 'Example: three names rose and two fell' });
    await expect(chart.locator('text').first()).toBeVisible();
    const drawn = await chart.evaluate((node) => {
      const frame = node.parentElement!.getBoundingClientRect();
      const words = [...node.querySelectorAll('text')].map((word) => word.getBoundingClientRect());
      const matrix = (node as SVGSVGElement).getScreenCTM()!;
      return { across: matrix.a, down: matrix.d, size: parseFloat(getComputedStyle(node.querySelector('text')!).fontSize), over: Math.max(frame.left - words[0]!.left, words[words.length - 1]!.right - frame.right) };
    });
    expect(drawn.across, 'nothing is stretched').toBeCloseTo(1, 2);
    expect(drawn.down).toBeCloseTo(1, 2);
    expect(drawn.size).toBeGreaterThanOrEqual(12);
    expect(drawn.over, 'the words stay inside').toBeLessThanOrEqual(1);

    const trail = page.getByRole('navigation', { name: 'How you got here' });
    await expect(trail.getByRole('button', { name: 'Back to EXA' })).toBeVisible();
    for (const step of await trail.getByRole('button').all()) {
      const box = (await step.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(43.5);
      expect(box.width).toBeGreaterThanOrEqual(43.5);
    }
  });
}

/** The parts from the design reviews: words in a margin or on a line never meet, and an empty bar shows in dark. */
for (const width of [320, 375, 1280]) {
  test(`named levels, an RSI reading and a stopped run fit at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');

    const chart = page.locator('[data-price-chart]').filter({ has: page.locator('[data-alert-area]') });
    await expect(chart.locator('[data-level-name]')).toHaveText(['+5%', 'Added', '-5%']);
    const margin = await chart.evaluate((node) => {
      const words = [...node.querySelectorAll('span.pl-\\[10px\\]')].map((word) => word.getBoundingClientRect()).sort((a, b) => a.top - b.top);
      const card = node.closest('.terminal-panel')!.getBoundingClientRect();
      return { apart: Math.min(...words.slice(1).map((word, at) => word.top + word.height / 2 - (words[at]!.top + words[at]!.height / 2))), over: Math.max(...words.map((word) => word.right)) - card.right };
    });
    expect(margin.apart, 'words in the margin keep a line apart').toBeGreaterThanOrEqual(15.5);
    expect(margin.over, 'and stay in the card').toBeLessThanOrEqual(0);

    const reading = page.locator('[data-rsi-reading]').filter({ has: page.getByRole('img', { name: /^Example RSI reading/ }) });
    const gaps = await reading.evaluate((node) => {
      const words = [...node.lastElementChild!.children].map((word) => word.getBoundingClientRect());
      return words.slice(1).map((word, at) => word.left - words[at]!.right);
    });
    for (const gap of gaps) expect(gap, 'the words under the reading do not meet').toBeGreaterThan(2);

    const strip = page.getByRole('progressbar', { name: 'Example run, stopped' });
    const parts = await strip.locator('[data-step]').evaluateAll((steps) => steps.map((step) => step.getBoundingClientRect().width));
    expect(parts).toHaveLength(6);
    for (const part of parts) expect(part, 'each step can be seen').toBeGreaterThanOrEqual(10);
  });
}

test('the empty part of a bar can be told from its card in dark', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/visual-library');
  const strip = page.getByRole('progressbar', { name: 'Example run, going' });
  await expect(strip).toBeVisible();
  // The visual library opens in dark.
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', 'light');
  const [track, panel] = await strip.evaluate((node) => {
    const probe = document.createElement('i');
    probe.style.color = 'var(--lyra-panel)';
    node.append(probe);
    const colours = [getComputedStyle(node.querySelector('[data-step="waiting"]')!).backgroundColor, getComputedStyle(probe).color];
    probe.remove();
    return colours;
  }) as [string, string];
  const light = (colour: string) => {
    const [red, green, blue] = colour.match(/[\d.]+/g)!.slice(0, 3).map((part) => {
      const share = Number(part) / 255;
      return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
    }) as [number, number, number];
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  // The well it was drawn in before is 1.05 to 1 or less.
  expect((light(track) + 0.05) / (light(panel) + 0.05)).toBeGreaterThan(1.3);
});
