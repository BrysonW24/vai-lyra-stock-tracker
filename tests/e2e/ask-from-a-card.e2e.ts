/**
 * A card's "Ask about this" opens Ask with its question asked, in Chrome's engine and in Safari's. Only a browser can
 * say whether the sheet fits, and that the question went in the request's body: a card can name a stock the reader
 * holds, and a web address is kept in histories and logs.
 */
import { TAP_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { asReturningVisitor, expect, started, test } from './support';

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
      await started(row);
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

      // A link in the closed fold is not on the screen yet, though a browser can still give its size.
      const fit = await sheet.evaluate((element, floor) => ({
        sideways: element.scrollWidth - element.clientWidth,
        short: [...element.querySelectorAll('button, a[href]')]
          .filter((control) => !control.closest('details:not([open])') && control.getClientRects().length > 0 && control.getBoundingClientRect().height < floor - 0.5)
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

/** The row on the cards themselves: Home's Ones to watch and Biggest moves, and a card with its own padding, as What moved your day has. */
const CARDS = [
  // This card holds its own answer, so the sheet draws it and asks no model.
  { at: '/visual-library/ones-to-watch', card: 'Ones to watch', has: 'on this list', question: /^Why is \S+ on this list\?$/, own: 'What could go wrong' },
  { at: '/visual-library', card: 'Biggest moves', has: 'moved the market', question: /^What moved the market today\?$/ },
  { at: '/visual-library', card: 'Example day', has: 'KSL', question: /^Example: why did KSL move on Friday\?$/ },
];
for (const theme of ['light', 'dark'] as const) {
  for (const width of [320, 375, 430, 1280]) {
    for (const { at, card, has, question, own } of CARDS) {
      test(`${card} ends with its question at ${width}, ${theme}`, async ({ page }, info) => {
        await page.setViewportSize({ width, height: 812 });
        await asReturningVisitor(page);
        await page.addInitScript((dark) => {
          localStorage.setItem('lyra.tourSeen', 'true');
          if (dark) localStorage.setItem('lyra-theme', 'dark');
        }, theme === 'dark');
        await page.route('**/api/ai/status', (route) =>
          route.fulfill({ json: { hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false, freeAvailable: true } }),
        );
        let asked = 0;
        await page.route('**/api/ai/chat', (route) => {
          asked += 1;
          return route.fulfill({ json: { ok: true, text: ANSWER, suggestions: [] } });
        });
        await page.goto(at);

        const row = page.getByRole('main').getByRole('button', { name: /Ask about this/ }).filter({ hasText: has });
        await expect(row).toHaveCount(1);
        await row.scrollIntoViewIfNeeded();
        // Pressed anywhere across the card, whatever padding the card has of its own.
        const edges = await row.evaluate((button) => {
          const line = button.closest('ul')!.getBoundingClientRect();
          const box = button.closest('section')!.getBoundingClientRect();
          return { left: line.left - box.left, right: box.right - line.right, foot: box.bottom - line.bottom, height: button.getBoundingClientRect().height };
        });
        expect(edges.left).toBeLessThanOrEqual(1.5);
        expect(edges.right).toBeLessThanOrEqual(1.5);
        expect(edges.foot).toBeLessThanOrEqual(10);
        expect(edges.height).toBeGreaterThanOrEqual(52);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), 'the page scrolls sideways').toBeLessThanOrEqual(width);
        await page.screenshot({ path: `import-shots/ask-row-${card.replaceAll(' ', '-').toLowerCase()}-${info.project.name}-${width}-${theme}.png` });

        const before = page.url();
        await row.click();
        const sheet = page.getByRole('dialog', { name: 'Lyra copilot chat' });
        await expect(sheet.getByText(`From ${card}`)).toBeVisible();
        await expect(sheet.getByText(question)).toBeVisible();
        await expect(sheet.getByText(own ?? 'A close above its 50-day line', { exact: Boolean(own) })).toBeVisible();
        expect(asked, 'questions sent to a model').toBe(own ? 0 : 1);
        if (own) expect(await sheet.evaluate((element) => element.scrollWidth - element.clientWidth), 'the answer runs past the sheet').toBe(0);
        expect(page.url()).toBe(before);
      });
    }
  }
}
