import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, started, test } from './support';

/**
 * A reader who asked their device for less motion is taken to a place at once, never slid there: the page itself,
 * a link that lands on an account section, and the chat as an answer arrives. Everyone else still gets the slide.
 */
type Asked = { slides: string[] };

/** Notes every scroll that code asks to slide whatever the reader's setting, before any of the app has run. */
async function noteSlides(page: Page) {
  await page.addInitScript(() => {
    const asked: Asked = { slides: [] };
    Object.assign(window, { asked });
    const note = (how: unknown) => {
      if (typeof how === 'object' && how !== null && (how as ScrollOptions).behavior === 'smooth') asked.slides.push(new Error('slide').stack ?? '');
    };
    for (const name of ['scrollIntoView', 'scrollTo', 'scrollBy', 'scroll'] as const) {
      const own = Element.prototype[name] as (...how: unknown[]) => void;
      Object.assign(Element.prototype, { [name](this: Element, ...how: unknown[]) { note(how[0]); return own.apply(this, how); } });
    }
    for (const name of ['scrollTo', 'scrollBy', 'scroll'] as const) {
      const own = window[name] as (...how: unknown[]) => void;
      Object.assign(window, { [name]: (...how: unknown[]) => { note(how[0]); return own.apply(window, how); } });
    }
  });
}
const slides = (page: Page) => page.evaluate(() => (window as unknown as { asked: Asked }).asked.slides);

/** How far down the page is straight after it is told to go 400 down, before a frame is drawn. */
const jump = (page: Page) => page.evaluate(() => {
  document.documentElement.scrollTo({ top: 400 });
  return document.documentElement.scrollTop;
});

for (const [setting, atOnce] of [['reduce', true], ['no-preference', false]] as const) {
  test(`the page and the chat ${atOnce ? 'go to a place at once' : 'slide to a place'} with motion set to ${setting}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: setting });
    await noteSlides(page);
    await asReturningVisitor(page);
    await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
    await page.route('**/api/ai/status', (route) => route.fulfill({ json: { hostedOpenAi: false, hostedOpenAiModel: '', sharedGoogle: false, freeAvailable: true } }));
    await page.route('**/api/ai/chat', (route) => route.fulfill({ json: { ok: true, text: 'A made-up answer. '.repeat(120), suggestions: [] } }));

    await page.goto('/');
    const ask = page.locator('[data-count="ask-open"]').filter({ visible: true }).first();
    await started(ask);
    const went = await jump(page);
    if (atOnce) expect(went).toBe(400);
    else expect(went).toBeLessThan(400);

    // The panel, which has a scroll of its own, is what a laptop opens. On a phone Ask is a page.
    await page.setViewportSize({ width: 1280, height: 800 });
    await ask.click();
    await page.getByRole('textbox', { name: 'Message to Lyra' }).fill('How is the market?');
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    const log = page.getByRole('log', { name: 'Conversation with Lyra' });
    await expect(log.getByText('A made-up answer.').first()).toBeVisible();
    expect(await log.evaluate((element) => getComputedStyle(element).scrollBehavior)).toBe(atOnce ? 'auto' : 'smooth');
    // The chat still follows the conversation down to its newest line.
    await expect.poll(() => log.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop)).toBeLessThanOrEqual(1);
    expect(await slides(page)).toEqual([]);
  });
}

test('a link to an account section is not slid to under less motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await noteSlides(page);
  await asReturningVisitor(page);
  await page.goto('/account/profile#acct-currency');
  await expect(page.locator('#acct-currency')).toBeInViewport();
  expect(await slides(page)).toEqual([]);
});

test('the setup page follows the same setting', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/setup-companion.html');
  const behaviour = () => page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  expect(await behaviour()).toBe('smooth');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  expect(await behaviour()).toBe('auto');
});
