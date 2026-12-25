/**
 * A card's "Ask about this" opens Ask with its question asked, in Chrome's engine and in Safari's. Only a browser can
 * say whether the sheet fits, and that the question went in the request's body: a card can name a stock the reader
 * holds, and a web address is kept in histories and logs.
 */
import { TAP_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { asReturningVisitor, expect, test } from './support';

const QUESTION = 'Example: why did NVDA move today?';
const ANSWER = 'Example: three things on record.\n\n- A contract\n- A purchase by an officer\n- A close above its 50-day line';

for (const theme of ['light', 'dark'] as const) {
  for (const width of [320, 375, 430, 1280]) {
    test(`a card's question is asked once and fits at ${width}, ${theme}`, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 812 });
      await asReturningVisitor(page);
      await page.addInitScript((dark) => {
        localStorage.setItem('lyra.tourSeen', 'true');
        if (dark) localStorage.setItem('lyra-theme', 'dark');
      }, theme === 'dark');
      // No model is asked: the two calls the sheet makes are answered here.
      await page.route('**/api/ai/status', (route) =>
        route.fulfill({ json: { hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false, freeAvailable: true } }),
      );
      const asked: string[] = [];
      let answer = () => {};
      const ready = new Promise<void>((resolve) => { answer = resolve; });
      await page.route('**/api/ai/chat', async (route) => {
        asked.push(route.request().postData() ?? '');
        await ready;
        await route.fulfill({ json: { ok: true, text: ANSWER, suggestions: [] } });
      });
      const addresses: string[] = [];
      page.on('request', (request) => addresses.push(request.url()));

      await page.goto('/visual-library');
      const row = page.getByRole('button', { name: /Ask about this/ }).first();
      await row.scrollIntoViewIfNeeded();
      expect((await row.boundingBox())!.height, 'the row on the card').toBeGreaterThanOrEqual(52);
      const before = page.url();
      await row.click();

      const sheet = page.getByRole('dialog', { name: 'Lyra copilot chat' });
      await expect(sheet.getByText('From Example card')).toBeVisible();
      await expect(sheet.getByText(QUESTION)).toBeVisible();
      await expect(sheet.getByRole('status')).toBeVisible();
      const shot = (state: string) => page.screenshot({ path: `import-shots/ask-card-${info.project.name}-${width}-${theme}-${state}.png` });
      await shot('reading');
      answer();
      await expect(sheet.getByText('A close above its 50-day line')).toBeVisible();
      await shot('answer');

      const fit = await sheet.evaluate((element, floor) => ({
        sideways: element.scrollWidth - element.clientWidth,
        short: [...element.querySelectorAll('button, a[href]')]
          .filter((control) => control.getClientRects().length > 0 && control.getBoundingClientRect().height < floor)
          .map((control) => control.textContent || control.getAttribute('aria-label')),
      }), TAP_FLOOR_PX);
      expect(fit).toEqual({ sideways: 0, short: [] });

      // The same card again shows the answer it has, and asks nothing.
      await sheet.getByRole('button', { name: 'Close' }).click();
      await expect(sheet).toBeHidden();
      await row.click();
      await expect(sheet.getByText('A close above its 50-day line')).toBeVisible();
      expect(asked).toHaveLength(1);
      expect(asked[0]).toContain(QUESTION);

      expect(page.url()).toBe(before);
      const words = addresses.map((address) => decodeURIComponent(address)).filter((address) => /why did|NVDA move|Example card/i.test(address));
      expect(words, 'the question in a web address').toEqual([]);
    });
  }
}
