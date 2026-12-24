/** Never to be merged. Saving a goal, and opening a copied # link, counted. */
import { randomUUID } from 'node:crypto';
import { devices, test, type Page, type PlaywrightWorkerArgs } from '@playwright/test';

async function signIn(page: Page) {
  const id = `aaaaaaaa${randomUUID().slice(8)}`;
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access_token = `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: id, role: 'authenticated', aud: 'authenticated', exp: 4102444800 })}.sample`;
  const session = { access_token, token_type: 'bearer', expires_in: 31536000, expires_at: 4102444800, refresh_token: `refresh-${id}`, user: { id } };
  await page.context().addCookies([{ name: 'sb-127-auth-token', value: `base64-${part(session)}`, domain: 'localhost', path: '/' }]);
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
}

const WIDTHS = { phone: { chromium: devices['Pixel 7'], webkit: devices['iPhone 15'] }, laptop: { chromium: devices['Desktop Chrome'], webkit: devices['Desktop Safari'] } };

/** The loop test's own steps: open, wait for load, type, save. */
async function saveGoal(page: Page, clock: string, wait: string) {
  await signIn(page);
  if (clock === 'fixed clock') await page.clock.setFixedTime(new Date());
  await page.goto('/?goal=1');
  if (wait === 'after 2 s') await page.waitForTimeout(2000);
  const goal = page.locator('#goal');
  await goal.getByLabel('Your goal amount').fill('50000');
  let posts = 0;
  const refreshes: string[] = [];
  page.on('response', async (response) => {
    const url = new URL(response.url());
    const headers = response.request().headers();
    if (url.pathname === '/api/account/goal' && response.request().method() === 'POST') posts += 1;
    if (!headers.rsc || headers['next-router-prefetch'] || headers['next-router-segment-prefetch'] || url.pathname !== '/') return;
    refreshes.push(`${response.status()} ${await response.finished().then(() => 'finished', () => 'broken off')}`);
  });
  await goal.getByRole('button', { name: 'Save', exact: true }).click();
  const shown = goal.getByText(/^Towards .*50,000$/).first();
  const seen = (timeout: number) => shown.waitFor({ timeout }).then(() => true, () => false);
  if (await seen(12_000)) return 'shown';
  if (posts === 0) return 'nothing was sent (typed before the page was ready)';
  const arrived = refreshes.join(', ') || 'none';
  // Does the page still answer a press, and does that bring the held-back page up?
  const again = await goal.getByRole('button', { name: /Set a goal|Change goal/ }).click({ timeout: 3_000 }).then(() => 'pressed', () => 'could not be pressed');
  const after = await seen(3_000);
  await page.reload();
  return `NEVER SHOWN, refreshes: ${arrived}, Set a goal ${again}, ${after ? 'which brought it up' : 'still not shown'}, ${await seen(12_000) ? 'a reload shows it' : 'a reload does not show it either'}`;
}

/** A cold open of a copied # link, and how far the page got. */
async function copiedLink(page: Page) {
  await page.addInitScript(() => {
    window.localStorage.setItem('lyra.tourSeen', 'true');
    const kept = window as unknown as { furthest: number };
    kept.furthest = 0;
    window.addEventListener('scroll', () => { kept.furthest = Math.max(kept.furthest, Math.round(window.scrollY)); }, { passive: true });
  });
  await page.goto('/privacy#your-rights');
  await page.waitForTimeout(5_000);
  const [inView, top, now, furthest] = await page.getByRole('heading', { level: 2, name: 'Your rights' }).evaluate((heading) => {
    const box = heading.getBoundingClientRect();
    return [box.top >= 0 && box.bottom <= window.innerHeight, Math.round(box.top), Math.round(window.scrollY), (window as unknown as { furthest: number }).furthest];
  });
  return inView ? 'at its section' : `NOT AT ITS SECTION, it is ${top} px away, scrolled ${now}, furthest ${furthest}`;
}

async function count(playwright: PlaywrightWorkerArgs['playwright'], engine: 'chromium' | 'webkit', width: 'phone' | 'laptop', tries: number, label: string, one: (page: Page) => Promise<string>) {
  test.setTimeout(10 * 60_000);
  const browser = await playwright[engine].launch();
  const { defaultBrowserType: _unused, ...device } = WIDTHS[width][engine];
  for (let n = 0; n < tries; n += 1) {
    const context = await browser.newContext({ ...device, baseURL: 'http://localhost:3044', locale: 'en-AU', timezoneId: 'Australia/Sydney' });
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    const outcome = await one(page).catch((error: Error) => `NOT COUNTED ${error.message.split('\n')[0]}`);
    console.log(`COUNT|${engine}|${width}|${label}|${outcome}`);
    await context.close();
  }
  await browser.close();
}

for (const engine of ['chromium', 'webkit'] as const) {
  for (const width of ['laptop', 'phone'] as const) for (const clock of ['normal clock', 'fixed clock']) for (const wait of ['at load', 'after 2 s']) for (const part of [1, 2]) {
    test(`${engine} ${width} save a goal, ${clock}, ${wait}, ${part} of 2`, ({ playwright }) => count(playwright, engine, width, 25, `save a goal|${clock}|${wait}`, (page) => saveGoal(page, clock, wait)));
  }
  for (const part of [1, 2]) test(`${engine} phone copied link ${part} of 2`, ({ playwright }) => count(playwright, engine, 'phone', 25, 'copied # link', copiedLink));
}
