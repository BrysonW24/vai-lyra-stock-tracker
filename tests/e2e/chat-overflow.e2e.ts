import { asReturningVisitor, expect, started, test } from './support';

/**
 * A chat answer stays inside its bubble (founder, 13 Dec 2026: "there is also like overflow in text").
 * A URL, a ticker list or a table row has no break point, so it used to widen the bubble past the
 * panel and the conversation scrolled sideways. Only layout can show that, so it is measured here.
 */
const URL_TOKEN = 'https://www.sec.gov/Archives/edgar/data/1045810/000104581026000123/nvda-20261031-ex991-quarterly-results.htm';
const TICKERS = 'NVDA,AMD,AVGO,TSM,ASML,MU,ARM,MRVL,ANET,SMCI,DELL,VRT,ALAB,CRDO,COHR,LITE,APH,GLW';
const ANSWER = [
  'The setup is measured from hourly bars and the score only reads what has closed. '.repeat(4),
  `Source: ${URL_TOKEN}`,
  TICKERS,
  '| Name | Score | RSI | MACD | Volume | Distance from 60-period low | State |\n|---|---|---|---|---|---|---|\n| NVDA | 82 | 44 | -0.12 | 1.4 | 6.2% | strong_setup |',
  `- ${TICKERS}\n- A short point`,
].join('\n\n');

for (const [width, height] of [[375, 812], [1280, 800]] as const) {
  test(`a long chat answer does not overflow at ${width} wide`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await asReturningVisitor(page);
    await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
    // No model is asked: the two calls the panel makes are answered here.
    await page.route('**/api/ai/status', (route) =>
      route.fulfill({ json: { hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false, freeAvailable: true } }),
    );
    await page.route('**/api/ai/chat', (route) => route.fulfill({ json: { ok: true, text: ANSWER, suggestions: [URL_TOKEN] } }));

    await page.goto('/');
    // A phone opens the chat from the bottom bar; a wide screen from the floating button.
    const ask = page.getByRole('button', { name: /^(Open )?Ask Lyra$/ }).filter({ visible: true }).first();
    await started(ask);
    await ask.click();
    await page.getByRole('textbox', { name: 'Message to Lyra' }).fill(`Tell me about ${TICKERS}`);
    await page.getByRole('button', { name: 'Send', exact: true }).click();

    const log = page.getByRole('log', { name: 'Conversation with Lyra' });
    await expect(log.getByText('A short point')).toBeVisible();
    await expect(log.getByRole('button', { name: URL_TOKEN })).toBeVisible();

    const spill = await log.evaluate((element) => {
      const edge = element.getBoundingClientRect().right;
      return {
        sideways: element.scrollWidth - element.clientWidth,
        past: [...element.querySelectorAll('*')].filter((child) => child.getBoundingClientRect().right > edge + 1).length,
      };
    });
    expect(spill).toEqual({ sideways: 0, past: 0 });
  });
}
