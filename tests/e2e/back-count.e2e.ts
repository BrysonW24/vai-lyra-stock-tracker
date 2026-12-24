/** A count, not a check, and never to be merged: how often Back, pressed while the next page is still loading, ends on the wrong page. */
import { devices, test, type Page } from '@playwright/test';

const EACH = 10;
const PHONES = { chromium: 'Pixel 7', webkit: 'iPhone 15' } as const;
const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const ready = (page: Page) => page.waitForFunction(() => Object.keys(document.querySelector('main') ?? {}).some((key) => key.startsWith('__react')));

/** Radar to Home, with Home's own answer held back a second and a half, then Back at once. */
async function held(page: Page, hash: string) {
  await page.context().addCookies([{ name: 'lyra_onboarded', value: '1', domain: 'localhost', path: '/' }]);
  await page.goto('/radar');
  await heading(page, "Today's scan").waitFor();
  await ready(page);
  if (hash) {
    await page.getByRole('link', { name: 'Skip to content' }).focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction((want) => location.hash === want, hash);
  }
  await page.route((url) => url.pathname === '/' && url.search.includes('_rsc'), async (route) => {
    if (!route.request().headers()['next-router-prefetch']) await new Promise((go) => setTimeout(go, 1500));
    await route.continue().catch(() => {});
  });
  const answer = page.waitForResponse((one) => new URL(one.url()).pathname === '/' && one.url().includes('_rsc') && !one.request().headers()['next-router-prefetch']);
  await page.locator('a[href="/"]:visible').first().click();
  await page.waitForURL((url) => url.pathname === '/');
  await page.getByTestId('app-loading').waitFor();
  await page.goBack();
  await (await answer).finished();
  await page.waitForTimeout(1000);
  const address = new URL(page.url()).pathname + new URL(page.url()).hash;
  if (await heading(page, 'Home').count()) return `WRONG late page drawn under ${address}`;
  return address === `/radar${hash}` && await heading(page, "Today's scan").isVisible() ? 'right' : `WRONG other, at ${address}`;
}

/** The Telegram guide to Welcome and Back as soon as the guide has gone, at the speed the server answers. Nothing is held. */
async function guide(page: Page) {
  await page.goto('/telegram');
  await ready(page);
  const part = page.getByRole('navigation', { name: 'Setup type' }).getByRole('link', { name: 'Commands' });
  await part.click();
  await page.waitForFunction(() => location.hash === '#commands');
  await page.getByRole('link', { name: 'Lyra home' }).first().click();
  await part.waitFor({ state: 'detached' });
  const early = await heading(page, 'Which stocks are bouncing back?').count() === 0;
  await page.goBack();
  await page.waitForTimeout(2500);
  const when = early ? 'pressed while loading' : 'pressed after it arrived';
  const address = new URL(page.url()).pathname + new URL(page.url()).hash;
  if (await heading(page, 'Which stocks are bouncing back?').count()) return `WRONG late page drawn under ${address}, ${when}`;
  return address === '/telegram#commands' && await part.isVisible() ? `right, ${when}` : `WRONG other, at ${address}, ${when}`;
}

const cases = { held: (page: Page) => held(page, ''), 'held-after-hash': (page: Page) => held(page, '#main'), guide };
test.describe.configure({ retries: 0 });
for (const engine of ['chromium', 'webkit'] as const) for (const [name, run] of Object.entries(cases)) for (let part = 1; part <= 5; part += 1) {
  test(`${engine} ${name} ${part} of 5`, async ({ playwright }) => {
    test.setTimeout(8 * 60_000);
    const browser = await playwright[engine].launch();
    const { defaultBrowserType: _unused, ...phone } = devices[PHONES[engine]];
    for (let n = 0; n < EACH; n += 1) {
      const context = await browser.newContext({ ...phone, baseURL: 'http://localhost:3043', locale: 'en-AU', timezoneId: 'Australia/Sydney' });
      const page = await context.newPage();
      page.setDefaultTimeout(20_000);
      const outcome = await run(page).catch((error: Error) => `NOT COUNTED ${error.message.split('\n')[0]}`);
      console.log(`COUNT|${engine}|${name}|${outcome}`);
      await context.close();
    }
    await browser.close();
  });
}
