import { asReturningVisitor, expect, test } from './support';

/**
 * Home's Australia tape on the narrowest phone (Lyra-comms, 25 Dec). At 320 the picture showed "verage cash rate":
 * the first letter under the tape's fade and the figure out of sight behind the hold button, because two figures do
 * not fit beside the tape's name there. Below 366 the tape now stands still with each name over its figure.
 * Only a browser lays this out, and Safari's engine lays out a wrapped row its own way, so both read it.
 */
test('at 320 the Australia tape shows each label and its figure whole, standing still', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await asReturningVisitor(page);
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
  await page.goto('/');
  const tape = page.locator('.tape[data-tape="Australia"]');
  // To the middle of the screen: scrolled only as far as needed, it can sit under the fixed bottom bar.
  await tape.evaluate((box) => box.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const figures = tape.getByRole('list', { name: 'Australia figures' }).getByRole('link');
  await expect(figures).toHaveCount(2);

  const read = () =>
    tape.evaluate((box) => {
      // Brought to the middle of the screen in the same step it is read in, and at once: Home is still filling in
      // above it, and a smooth or earlier scroll leaves it somewhere else by the time a point is read.
      box.scrollIntoView({ block: 'center', behavior: 'instant' });
      const frame = box.getBoundingClientRect();
      const row = box.querySelector('ul')!;
      // Whole: inside the tape and the screen, and the top thing at its own two ends, so nothing lies over it.
      // Says what is wrong, or nothing.
      const fault = (part: Element): string => {
        const at = part.getBoundingClientRect();
        const words = `"${(part.textContent ?? '').trim() || part.tagName.toLowerCase()}"`;
        const span = `${Math.round(at.left)} to ${Math.round(at.right)}`;
        if (at.left < frame.left || at.right > frame.right) return `${words} (${span}) runs outside the tape (${Math.round(frame.left)} to ${Math.round(frame.right)})`;
        if (at.right > window.innerWidth) return `${words} (${span}) runs off the screen`;
        const y = at.y + at.height / 2;
        for (const x of [at.left + 1, at.right - 1]) {
          const hit = document.elementFromPoint(x, y);
          if (hit !== null && (part === hit || part.contains(hit) || hit.contains(part))) continue;
          const over = hit === null ? 'nothing (off the screen)' : `<${hit.tagName.toLowerCase()}${typeof hit.className === 'string' && hit.className ? ` class="${hit.className.slice(0, 60)}"` : ''}> "${(hit.textContent ?? '').trim().slice(0, 40)}"`;
          return `${words} is under ${over} at ${Math.round(x)},${Math.round(y)}`;
        }
        return '';
      };
      // A part that draws: the empty turn that ends a figure's first line has a width and no height.
      const drawn = (part: Element) => part.getBoundingClientRect().width > 0 && part.getBoundingClientRect().height > 0;
      const hold = box.querySelector('button[aria-pressed]');
      return {
        height: frame.height,
        faded: [getComputedStyle(row).maskImage, getComputedStyle(row).webkitMaskImage].some((mask) => mask !== 'none' && mask !== ''),
        holdShown: hold !== null && getComputedStyle(hold).display !== 'none',
        sideways: document.documentElement.scrollWidth > window.innerWidth,
        title: fault(box.querySelector('a[href="/economy"]')!),
        figures: [...row.querySelectorAll('li a')].map((link) => {
          const name = link.querySelector('span')!;
          const value = link.querySelector('b')!;
          return {
            name: name.textContent,
            faults: [...link.children].filter(drawn).map(fault).filter(Boolean),
            oneLineEach: name.getBoundingClientRect().height < 24 && value.getBoundingClientRect().height < 24,
            nameAbove: name.getBoundingClientRect().bottom <= value.getBoundingClientRect().top + 1,
            press: link.getBoundingClientRect().height,
            x: link.getBoundingClientRect().x,
          };
        }),
      };
    });

  const first = await read();
  expect(first.title, 'the tape name is cut or covered').toBe('');
  expect(first.faded, 'the row is faded at an edge').toBe(false);
  expect(first.holdShown, 'a hold button on a tape that does not move').toBe(false);
  expect(first.sideways, 'the page scrolls sideways').toBe(false);
  for (const figure of first.figures) {
    expect(figure.faults, `${figure.name} is cut or covered`).toEqual([]);
    expect(figure.nameAbove, `${figure.name} is not above its figure`).toBe(true);
    expect(figure.oneLineEach, `${figure.name} wraps`).toBe(true);
    expect(figure.press, `${figure.name} press area`).toBeGreaterThanOrEqual(44);
  }
  // "Cash rate" on the sample, "Average cash rate" when it is the RBA's own figure: the longer name is in the unit test.
  expect(first.figures.map((figure) => figure.name)).toEqual([expect.stringMatching(/ash rate$/), 'AUD/USD']);

  // Standing still: the same places a moment later.
  await page.waitForTimeout(700);
  const later = await read();
  expect(later.figures.map((figure) => figure.x)).toEqual(first.figures.map((figure) => figure.x));
  expect(later.height).toBe(first.height);
});

test('at 375 the Australia tape is still one row beside its name', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await asReturningVisitor(page);
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
  await page.goto('/');
  const tape = page.locator('.tape[data-tape="Australia"]');
  // To the middle of the screen: scrolled only as far as needed, it can sit under the fixed bottom bar.
  await tape.evaluate((box) => box.scrollIntoView({ block: 'center', behavior: 'instant' }));
  const shape = await tape.evaluate((box) => ({
    height: box.getBoundingClientRect().height,
    nameBesideRow: box.querySelector('a[href="/economy"]')!.getBoundingClientRect().width < box.getBoundingClientRect().width / 2,
    stillRow: getComputedStyle(box.querySelector('ul')!).display,
    turn: getComputedStyle(box.querySelector('.tape-run [aria-hidden]')!).display,
  }));
  // One row: the height of one press area and the panel's edge, not two lines.
  expect(shape.height).toBeGreaterThanOrEqual(44);
  expect(shape.height).toBeLessThan(56);
  expect(shape.nameBesideRow).toBe(true);
  expect(shape.stillRow).toBe('none');
  expect(shape.turn).toBe('none');
});
