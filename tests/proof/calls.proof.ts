/** Never to be merged. How often one page, and one tap, asks who is signed in; a sign-in that needs renewing; and the headers sent. */
import { readFileSync } from 'node:fs';
import { expect, test, type Page, type Request } from '@playwright/test';
import { ready, signIn } from './support';

const log = () => readFileSync('proof/requests.txt', 'utf8').split('\n').filter(Boolean);
const kind = (request: Request) => {
  const headers = request.headers();
  const { pathname } = new URL(request.url());
  if (pathname.startsWith('/_next/')) return '';
  if (headers['next-router-segment-prefetch']) return 'ahead-part';
  if (headers['next-router-prefetch']) return 'ahead';
  if (headers.rsc) return 'page-data';
  if (pathname.startsWith('/api/')) return 'api';
  return request.resourceType() === 'document' ? 'document' : '';
};
/** Everything the browser asked the app for, and what the app asked the sign-in service, until both go quiet. */
async function during(page: Page, act: () => Promise<unknown>) {
  const asked: string[] = [];
  const hear = (request: Request) => { if (request.url().startsWith('http://localhost:3044')) { const is = kind(request); if (is) asked.push(is); } };
  page.on('request', hear);
  const from = log().length;
  await act();
  for (let last = -1, quiet = 0; quiet < 4;) {
    await page.waitForTimeout(700);
    const now = log().length + asked.length;
    quiet = now === last ? quiet + 1 : 0;
    last = now;
  }
  page.off('request', hear);
  const lines = log().slice(from);
  const by = [...new Set(asked)].sort().map((is) => `${is}=${asked.filter((one) => one === is).length}`).join(' ');
  return `who=${lines.filter((line) => line.startsWith('auth user')).length} renewed=${lines.filter((line) => line === 'auth renewed').length} | ${by}`;
}

for (const width of [375, 1280]) for (let round = 1; round <= 3; round += 1) test(`calls at ${width}, round ${round}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 812 });
  await signIn(page);
  for (const path of ['/', '/portfolio', '/watchlist', '/radar', '/account/notifications']) {
    console.log(`CALLS|${width}|open ${path}|${await during(page, () => page.goto(path))}`);
  }
  await page.goto('/');
  await during(page, () => ready(page));
  for (const to of ['/portfolio', '/watchlist', '/updates']) {
    const link = page.locator(`a[href="${to}"]:visible`).first();
    console.log(`CALLS|${width}|tap ${to}|${await during(page, async () => { await link.click({ timeout: 20_000 }); await expect.poll(() => new URL(page.url()).pathname).toBe(to); })}`);
  }
  // The control: the same check, made once more on a page already open, is one document and no taps.
  console.log(`CALLS|${width}|reload /updates|${await during(page, () => page.reload())}`);
});

for (let round = 1; round <= 3; round += 1) test(`a sign-in that needs renewing, round ${round}`, async ({ page }) => {
  await signIn(page, Math.floor(Date.now() / 1000) - 60);
  const before = (await page.context().cookies()).find(({ name }) => name === 'sb-127-auth-token')!.value;
  const said = await during(page, () => page.goto('/portfolio'));
  const saved = (await page.context().cookies()).filter(({ name }) => name.startsWith('sb-127-auth-token'));
  console.log(`RENEW|${said}|at ${new URL(page.url()).pathname}|saved again ${saved.length > 0 && saved[0].value !== before}|portfolio ${await page.getByRole('heading', { level: 1, name: 'Portfolio' }).count()}`);
});

test('the headers', async ({ page }) => {
  const show = async (name: string, path: string) => {
    const reply = await page.request.get(path, { maxRedirects: 0 });
    for (const { name: header, value } of reply.headersArray()) console.log(`HEAD|${name}|${reply.status()}|${header.toLowerCase()}: ${/^(date|etag|content-length)$/i.test(header) ? '(varies)' : value}`);
  };
  await show('public /privacy', '/privacy');
  await show('public /welcome', '/welcome');
  await show('signed out /portfolio', '/portfolio');
  await signIn(page);
  await show('signed in /portfolio', '/portfolio');
  await show('signed in /account/notifications', '/account/notifications');
  await show('api /api/health', '/api/health');
  await show('api signed in /api/preferences', '/api/preferences');
});
