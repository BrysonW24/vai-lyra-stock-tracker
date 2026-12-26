import { asReturningVisitor, expect, expectNoCrash, test } from './support';

/** Ask with a phone's keyboard up: what was said last stays in view above the box, however long or short the chat. */
const LONG = 'The setup is measured from hourly bars and the score only reads what has closed. '.repeat(12);

// No browser here has a phone's keyboard, so the page is told how much of the screen one covers. It opens in two steps, as some do.
for (const [width, height, keyboard] of [[320, 568, 253], [375, 812, 336]]) {
  for (const [chat, text] of [['short', 'NVDA scores 61 out of 100.'], ['long', LONG]]) {
    test(`with the keyboard up at ${width}, the end of a ${chat} answer is above the box`, async ({ page, problems }, info) => {
      await page.setViewportSize({ width, height });
      await asReturningVisitor(page);
      await page.addInitScript(() => {
        localStorage.setItem('lyra.tourSeen', 'true');
        const view = new EventTarget();
        let covers = 0;
        Object.defineProperties(view, {
          height: { get: () => window.innerHeight - covers }, width: { get: () => window.innerWidth },
          offsetTop: { value: 0 }, offsetLeft: { value: 0 }, scale: { value: 1 },
        });
        Object.defineProperty(window, 'visualViewport', { configurable: true, value: view });
        window.addEventListener('test-keyboard', (event) => { covers = (event as CustomEvent<number>).detail; view.dispatchEvent(new Event('resize')); });
      });
      await page.route('**/api/ai/status', (route) => route.fulfill({ json: { hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false, freeAvailable: true } }));
      await page.route('**/api/ai/chat', (route) => route.fulfill({ json: { ok: true, text, suggestions: [] } }));
      const cover = (px: number) => page.evaluate((detail) => window.dispatchEvent(new CustomEvent('test-keyboard', { detail })), px);

      await page.goto('/ask');
      await expect(page.getByRole('button', { name: /calendar/i }).first()).toBeEnabled();
      const box = page.getByRole('textbox', { name: 'Message to Lyra' });
      await box.fill('How is NVDA?');
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await expect(page.locator('[data-answer]')).toBeVisible();
      await box.click();
      await cover(180);
      await cover(keyboard);
      await expect(page.getByText('How it works', { exact: true })).toBeHidden();

      const places = () => box.evaluate((field, covered) => {
        const foot = field.closest('.sticky')!.getBoundingClientRect();
        const answer = [...document.querySelectorAll('[data-answer]')].pop()!.getBoundingClientRect();
        return { aboveTheBox: answer.bottom <= foot.top + 1, inView: answer.bottom > 0, boxAboveTheKeyboard: foot.bottom <= window.innerHeight - covered + 1 };
      }, keyboard);
      await expect.poll(places).toEqual({ aboveTheBox: true, inView: true, boxAboveTheKeyboard: true });
      await page.screenshot({ path: `import-shots/ask-page-keyboard-${chat}-${info.project.name}-${width}.png` });

      // Closed again, the room it took is gone and the small print is back.
      await cover(0);
      await expect(page.getByText('How it works', { exact: true })).toBeVisible();
      await expectNoCrash(page);
      expect(problems).toEqual([]);
    });
  }
}
