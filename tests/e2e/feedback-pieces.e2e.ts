import { asReturningVisitor, expect, test } from './support';

/** What only a browser can say about the feedback pieces: which way the steps run, and what fits. */
for (const width of [320, 375, 1280]) {
  test(`the feedback pieces fit and run the right way at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await asReturningVisitor(page);
    await page.goto('/visual-library');

    const steps = (label: string) => page.getByRole('list', { name: label }).evaluate((list) => {
      const row = list.getBoundingClientRect();
      return [...list.children].map((step) => {
        const { left, right, top } = step.getBoundingClientRect();
        // The joining line reaches into the gap on purpose; nothing else may pass its step's edge.
        const whole = [...step.querySelectorAll('*')].every((part) => part.closest('[aria-hidden]') !== null || part.getBoundingClientRect().right <= right + 0.5);
        return { left: Math.round(left), top: Math.round(top), inside: left >= row.left - 0.5 && right <= row.right + 0.5, whole };
      });
    });

    const full = await steps('Example: how feedback works');
    expect(full).toHaveLength(3);
    // Down the card on a phone, across it where the card has the room.
    expect(new Set(full.map(({ left }) => left)).size).toBe(width < 768 ? 1 : 3);
    expect(new Set(full.map(({ top }) => top)).size).toBe(width < 768 ? 3 : 1);
    // The short row is across at every width.
    const short = await steps('Example: four short steps');
    expect(new Set(short.map(({ top }) => top)).size).toBe(1);
    for (const step of [...full, ...short]) expect(step).toMatchObject({ inside: true, whole: true });

    // On a wide screen a narrow card, such as a sheet, still runs them down with nothing cut.
    await page.getByRole('list', { name: 'Example: how feedback works' }).evaluate((list) => { list.parentElement!.style.width = '260px'; });
    const narrow = await steps('Example: how feedback works');
    expect(new Set(narrow.map(({ left }) => left)).size).toBe(1);
    for (const step of narrow) expect(step).toMatchObject({ inside: true, whole: true });

    // A long post scrolls inside its card, and its labels stay in view under it.
    const post = page.getByRole('group', { name: 'Example post', exact: true });
    const words = post.getByRole('group', { name: 'The words' });
    const box = await words.evaluate((el) => ({ shown: el.clientHeight, all: el.scrollHeight, across: el.scrollWidth - el.clientWidth }));
    expect(box.shown).toBeLessThanOrEqual(240);
    expect(box.all).toBeGreaterThan(box.shown);
    expect(box.across).toBe(0);
    await words.focus();
    await page.keyboard.press('End');
    await expect.poll(() => words.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    await expect(post.getByText('beta', { exact: true })).toBeVisible();

    const area = page.getByRole('textbox', { name: 'Example: what should change?' });
    expect((await area.boundingBox())!.height).toBeGreaterThanOrEqual(96);
    await area.fill(Array.from({ length: 30 }, (_, i) => `Line ${i}`).join('\n'));
    expect((await area.boundingBox())!.height).toBeLessThanOrEqual(240);
  });
}
