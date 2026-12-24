/** Never to be merged. A link whose answer arrives and is never shown: the Chart Pack's section link, signed in, on a phone. */
import { devices, test } from '@playwright/test';
import { ready, signIn } from './support';

for (const engine of ['chromium', 'webkit'] as const) for (let part = 1; part <= 5; part += 1) test(`${engine} ${part} of 5`, async ({ playwright }) => {
  test.setTimeout(8 * 60_000);
  const browser = await playwright[engine].launch();
  const { defaultBrowserType: _unused, ...phone } = devices[engine === 'webkit' ? 'iPhone 15' : 'Pixel 7'];
  for (let n = 0; n < 10; n += 1) {
    const context = await browser.newContext({ ...phone, baseURL: 'http://localhost:3044', locale: 'en-AU', timezoneId: 'Australia/Sydney' });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    const outcome = await (async () => {
      await signIn(page);
      await page.goto('/economy/chart-pack');
      await ready(page);
      let ended = 'no answer';
      page.on('requestfinished', (request) => { if (request.url().includes('section=australian-growth') && !request.headers()['next-router-prefetch']) ended = 'answer finished'; });
      await page.getByRole('link', { name: /Australian Growth/ }).click();
      return page.getByRole('heading', { level: 1, name: 'Australian Growth' }).waitFor({ timeout: 12_000 }).then(() => 'shown', () => `NEVER SHOWN, ${ended}, address ${new URL(page.url()).search || 'unchanged'}`);
    })().catch((error: Error) => `NOT COUNTED ${error.message.split('\n')[0]}`);
    console.log(`COUNT|${engine}|chart-pack link|${outcome}`);
    await context.close();
  }
  await browser.close();
});
