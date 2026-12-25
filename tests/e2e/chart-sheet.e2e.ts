import { asReturningVisitor, expect, test } from './support';

/** The kit's payoff line and band, measured in the visual library: every word clear of the others, of the line and of the band, and inside its card. */
for (const width of [320, 375, 1280]) {
  test(`a payoff line, a band and their words fit at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');
    const charts = page.locator('[data-payoff-chart], [data-band-chart]');
    await expect(charts.first()).toBeVisible();
    await expect(charts).toHaveCount(5);
    for (const chart of await charts.all()) {
      const found = await chart.evaluate((node) => {
        const box = (part: Element) => { const { left, right, top, bottom } = part.getBoundingClientRect(); return { left, right, top, bottom }; };
        const all = (mark: string) => [...node.querySelectorAll(mark)].map((part) => ({ says: part.textContent ?? '', ...box(part) }));
        // The line and the band's edge as drawn, point by point on the screen.
        const drawn = [...node.querySelectorAll<SVGPathElement>('[data-line], [data-band]')].flatMap((path) => {
          const toScreen = path.getScreenCTM()!;
          const long = path.getTotalLength();
          return Array.from({ length: 401 }, (_, step) => { const { x, y } = path.getPointAtLength((long * step) / 400).matrixTransform(toScreen); return { x, y }; });
        });
        const picture = node.matches('[role="img"]') ? node : node.querySelector('[role="img"]')!;
        return { name: picture.getAttribute('aria-label')!, words: all('[data-shaded-word]'), others: [...all('[data-scale]'), ...all('[data-foot-word]'), ...all('[data-foot-day]')], dots: all('[data-even], [data-band-dot]'), under: all('[data-even-under]'), drawn, card: box(node) };
      });
      const meet = (a: (typeof found.words)[number], b: (typeof found.words)[number]) => a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5;
      const every = [...found.words, ...found.others, ...found.under];
      expect(found.words.length, `${found.name}: its words are drawn`).toBeGreaterThan(0);
      for (const [place, word] of every.entries()) {
        expect(word.left, `${found.name}: ${word.says} starts inside`).toBeGreaterThanOrEqual(found.card.left - 1);
        expect(word.right, `${found.name}: ${word.says} ends inside`).toBeLessThanOrEqual(found.card.right + 1);
        for (const other of every.slice(place + 1)) expect(meet(word, other), `${found.name}: ${word.says} is clear of ${other.says}`).toBe(false);
      }
      for (const word of found.words) {
        for (const dot of found.dots) expect(meet(word, dot), `${found.name}: ${word.says} is clear of the dot`).toBe(false);
        const covered = found.drawn.filter(({ x, y }) => x > word.left && x < word.right && y > word.top && y < word.bottom);
        expect(covered, `${found.name}: ${word.says} covers no line`).toEqual([]);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'nothing runs off the side').toBeLessThanOrEqual(width);
  });
}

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
