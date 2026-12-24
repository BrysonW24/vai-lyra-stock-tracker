/** Never to be merged. Three presses, signed in, whose answer was seen to arrive without the screen changing. */
import { randomUUID } from 'node:crypto';
import { devices, test, type Page } from '@playwright/test';

async function signIn(page: Page) {
  const id = `aaaaaaaa${randomUUID().slice(8)}`;
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access_token = `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: id, role: 'authenticated', aud: 'authenticated', exp: 4102444800 })}.sample`;
  const session = { access_token, token_type: 'bearer', expires_in: 31536000, expires_at: 4102444800, refresh_token: `refresh-${id}`, user: { id } };
  await page.context().addCookies([{ name: 'sb-127-auth-token', value: `base64-${part(session)}`, domain: 'localhost', path: '/' }]);
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
}

const presses = {
  'save a goal': {
    from: '/?goal=1', answer: (url: URL) => url.pathname === '/',
    before: (page: Page) => page.locator('#goal').getByLabel('Your goal amount').fill('50000'),
    target: (page: Page) => page.locator('#goal').getByRole('button', { name: 'Save', exact: true }),
    shown: (page: Page) => page.locator('#goal').getByText(/^Towards .*50,000$/).first(),
  },
  'chart pack section': {
    from: '/economy/chart-pack', answer: (url: URL) => url.search.includes('section=australian-growth'), before: async () => {},
    target: (page: Page) => page.getByRole('link', { name: /Australian Growth/ }),
    shown: (page: Page) => page.getByRole('heading', { level: 1, name: 'Australian Growth' }),
  },
  'small caps to POWL': {
    from: '/small-caps', answer: (url: URL) => url.pathname === '/small-caps/POWL', before: async () => {},
    target: (page: Page) => page.locator('a[href="/small-caps/POWL"]:visible').first(),
    shown: (page: Page) => page.getByRole('heading', { level: 1 }).filter({ hasText: /Powell|POWL/ }).first(),
  },
};
const WIDTHS = { phone: { chromium: devices['Pixel 7'], webkit: devices['iPhone 15'] }, laptop: { chromium: devices['Desktop Chrome'], webkit: devices['Desktop Safari'] } };

/** Pressed as soon as the page works, or once it has gone quiet and the pointer has rested on it, as the walk does. */
async function press(page: Page, name: keyof typeof presses, calm: boolean) {
  const one = presses[name];
  await signIn(page);
  await page.goto(one.from);
  await page.waitForFunction(() => Object.keys(document.querySelector('main') ?? {}).some((key) => key.startsWith('__react')));
  if (calm) { await page.waitForLoadState('networkidle'); await page.waitForTimeout(500); }
  await one.before(page);
  if (calm) await one.target(page).hover();
  const heard: string[] = [];
  const start = Date.now();
  page.on('response', async (response) => {
    const headers = response.request().headers();
    if (!headers.rsc || headers['next-router-prefetch'] || headers['next-router-segment-prefetch'] || !one.answer(new URL(response.url()))) return;
    const ended = await response.finished().then(() => 'finished', () => 'broken off');
    heard.push(`${response.status()} ${ended} ${Date.now() - start < 2000 ? 'within 2 s' : 'later'}`);
  });
  await one.target(page).click();
  const seen = await one.shown(page).waitFor({ timeout: 12_000 }).then(() => true, () => false);
  if (seen) return 'shown';
  const address = new URL(page.url()).pathname + new URL(page.url()).search;
  await page.reload();
  const there = await one.shown(page).waitFor({ timeout: 12_000 }).then(() => 'a reload shows it', () => 'a reload does not show it either');
  return `NEVER SHOWN, answers: ${heard.join(', ') || 'none'}, address ${address}, ${there}`;
}

for (const engine of ['chromium', 'webkit'] as const) for (const width of ['phone', 'laptop'] as const) for (const name of Object.keys(presses) as (keyof typeof presses)[]) for (let part = 1; part <= 4; part += 1) {
  test(`${engine} ${width} ${name} ${part} of 4`, async ({ playwright }) => {
    test.setTimeout(8 * 60_000);
    const browser = await playwright[engine].launch();
    const { defaultBrowserType: _unused, ...device } = WIDTHS[width][engine];
    for (let n = 0; n < 10; n += 1) {
      const context = await browser.newContext({ ...device, baseURL: 'http://localhost:3044', locale: 'en-AU', timezoneId: 'Australia/Sydney' });
      const page = await context.newPage();
      page.setDefaultTimeout(20_000);
      const calm = n % 2 === 0;
      const outcome = await press(page, name, calm).catch((error: Error) => `NOT COUNTED ${error.message.split('\n')[0]}`);
      console.log(`COUNT|${engine}|${width}|${name}|${calm ? 'settled' : 'at once'}|${outcome}`);
      await context.close();
    }
    await browser.close();
  });
}
