import { asReturningVisitor, expect, test } from './support';
import { TAP_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';

/**
 * The Learn link under an Ask answer (learn-ask-links-v3.html): right under the answer, and under the
 * confirm card where the answer carries one, so Confirm and Not now never move when the link arrives.
 * No model is asked: the reply is faked, and the link comes from code reading the question.
 */
const CASES = [
  { name: 'answer', question: 'What is RSI?', reply: { ok: true, text: 'RSI compares recent rises with recent falls, on a scale from 0 to 100.', suggestions: [] }, card: false },
  {
    name: 'confirm-card',
    question: 'Add ADBE to my watchlist, and what is RSI?',
    reply: { ok: true, text: 'I can add ADBE to your watchlist. RSI compares recent rises with recent falls.', suggestions: [], action: { type: 'add_watchlist', symbol: 'ADBE', company: 'Adobe · Software', score: 72 } },
    card: true,
  },
] as const;

for (const theme of ['light', 'dark'] as const) {
  for (const width of [320, 375]) {
    for (const { name, question, reply, card } of CASES) {
      test(`the Learn link sits under the ${name} at ${width}, ${theme}`, async ({ page }, info) => {
        await page.setViewportSize({ width, height: 812 });
        await asReturningVisitor(page);
        await page.addInitScript((dark) => {
          localStorage.setItem('lyra.tourSeen', 'true');
          if (dark) localStorage.setItem('lyra-theme', 'dark');
        }, theme === 'dark');
        await page.route('**/api/ai/status', (route) =>
          route.fulfill({ json: { hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false, freeAvailable: true } }),
        );
        await page.route('**/api/ai/chat', (route) => route.fulfill({ json: reply }));

        await page.goto('/');
        await page.locator('[data-count="ask-open"]').filter({ visible: true }).first().click();
        await page.getByRole('textbox', { name: 'Message to Lyra' }).fill(question);
        await page.getByRole('button', { name: 'Send', exact: true }).click();

        // On a phone Ask is a page.
        await expect(page).toHaveURL(/\/ask$/);
        const sheet = page.getByRole('main');
        const link = sheet.getByRole('list', { name: 'Learn' }).getByRole('link', { name: 'Learn: RSI in plain words' });
        await expect(link).toBeVisible();
        await expect(link).toHaveAttribute('href', '/education/lesson/lyra-itself/rsi-in-plain-words');
        await link.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `import-shots/ask-learn-${name}-${info.project.name}-${width}-${theme}.png` });

        const box = (await link.boundingBox())!;
        expect(box.height, 'the link is a full press area').toBeGreaterThanOrEqual(TAP_FLOOR_PX - 0.5);
        expect(await sheet.evaluate((element) => element.scrollWidth - element.clientWidth), 'nothing runs off the side').toBe(0);

        if (card) {
          const notNow = sheet.getByRole('button', { name: 'Not now' });
          await expect(notNow).toBeVisible();
          const button = (await notNow.boundingBox())!;
          expect(box.y, 'the link is under the confirm card').toBeGreaterThanOrEqual(button.y + button.height - 0.5);
        }
      });
    }
  }
}
