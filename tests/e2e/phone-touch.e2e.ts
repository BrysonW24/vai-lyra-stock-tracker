import { asReturningVisitor, expect, test } from './support';

/**
 * Sizes that only exist on a touch screen. The app's stylesheet lifts tick boxes and radio buttons
 * to 28px under `pointer: coarse`, and the page walk in phone.e2e.ts leaves both out of its control
 * check (a tick box is small by design), so nothing else measures them. This draws one of each in
 * the real page, in a real browser with touch on, and measures it (walk rows 367 and 368).
 */
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

test('phone fit: a tick box and a radio button are 28px or more on a touch screen', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/');

  // If the browser does not report a touch screen, the sizes below would say nothing.
  expect(await page.evaluate(() => window.matchMedia('(pointer: coarse)').matches)).toBe(true);

  const drawn = await page.evaluate(() =>
    ['checkbox', 'radio'].map((type) => {
      const input = document.createElement('input');
      input.type = type;
      document.body.append(input);
      const box = input.getBoundingClientRect();
      input.remove();
      return { type, width: box.width, height: box.height };
    }),
  );
  for (const control of drawn) {
    expect(control.width, `${control.type} width`).toBeGreaterThanOrEqual(28);
    expect(control.height, `${control.type} height`).toBeGreaterThanOrEqual(28);
  }
});
