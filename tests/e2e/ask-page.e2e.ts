import { asReturningVisitor, expect, expectNoCrash, started, test } from './support';

/** Ask as a page on a phone: one press from the bar, the box at the thumb, and nothing that moves or runs off the side. */
const ASK = '[data-count="ask-open"]';
const ANSWER = 'The setup is measured from hourly bars and the score only reads what has closed. '.repeat(12);

for (const width of [320, 375, 430]) {
  test(`Ask opens from a stock's page at ${width}, and keeps the chat`, async ({ page, problems }, info) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 812 });
    await asReturningVisitor(page);
    await page.addInitScript(() => localStorage.setItem('lyra.tourSeen', 'true'));
    await page.route('**/api/ai/status', async (route) => {
      await new Promise((done) => setTimeout(done, 400));
      await route.fulfill({ json: { hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false, freeAvailable: true, authenticated: false } });
    });
    await page.route('**/api/ai/chat', (route) => route.fulfill({ json: { ok: true, text: ANSWER, suggestions: [] } }));
    const shot = (name: string) => page.screenshot({ path: `import-shots/ask-page-${name}-${info.project.name}-${width}.png` });

    await page.goto('/tickers/NVDA');
    const ask = page.locator(ASK).filter({ visible: true }).first();
    await started(ask);
    // Ask is the one item of the bar in Lyra's colours, and as easy to press as the rest.
    const nav = page.getByRole('navigation', { name: 'Primary' });
    const coloured = await nav.locator('a, button').evaluateAll((items) => items.filter((item) =>
      [item, ...item.querySelectorAll('*')].some((el) => getComputedStyle(el).backgroundImage.includes('gradient'))).map((item) => item.getAttribute('data-count')));
    expect(coloured).toEqual(['ask-open']);
    const press = (await ask.boundingBox())!;
    expect(Math.min(press.width, press.height)).toBeGreaterThanOrEqual(44);
    await ask.click();
    await expect(page).toHaveURL(/\/ask$/);
    await expect(nav.locator(ASK)).toHaveAttribute('aria-current', 'page');
    await expect(page.getByText('From NVDA', { exact: true })).toBeVisible();
    const box = page.getByRole('textbox', { name: 'Message to Lyra' });
    const heading = page.getByText('Try one', { exact: true });
    const before = [await box.boundingBox(), await heading.boundingBox()];
    await shot('opening');
    await expect(page.getByRole('button', { name: /calendar/i }).first()).toBeEnabled();
    expect([await box.boundingBox(), await heading.boundingBox()], 'nothing moves when the questions arrive').toEqual(before);
    await shot('start');

    // The box sits above the bar, not behind it, and nothing is wider than the phone.
    const bar = (await page.getByRole('navigation', { name: 'Primary' }).boundingBox())!;
    const at = (await box.boundingBox())!;
    expect(at.y + at.height).toBeLessThanOrEqual(bar.y);
    const sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await sideways()).toBe(0);

    await box.fill('What changed?');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    const log = page.getByRole('log', { name: 'Conversation with Lyra' });
    await expect(log.getByText('The setup is measured').first()).toBeVisible();
    // A long answer is read from its first line: its question is in view, under the bar at the top.
    await expect(log.getByText('What changed?', { exact: true })).toBeInViewport();
    expect(await sideways()).toBe(0);
    await shot('answer');

    await page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Watchlist' }).click();
    await expect(page).toHaveURL(/\/watchlist$/);
    await page.locator(ASK).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/ask$/);
    await expect(log.getByText('The setup is measured').first()).toBeVisible();
    await expect(page.getByText(/^Started /)).toBeAttached();
    await shot('back');
    await expectNoCrash(page);
    expect(problems).toEqual([]);
  });
}
