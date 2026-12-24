import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { expect, test } from '../e2e/support';

/** One browser, two sample accounts, in the real app: each finds their own values, and Back after Sign out opens the welcome page. */
type SampleUser = { id: string; email: string };
const { users } = JSON.parse(readFileSync(join(__dirname, 'rows.json'), 'utf8')) as { users: SampleUser[] };
const [FIRST, SECOND] = users;

/** The made-up session the stand-in reads back, as pictures.shots.ts makes it. */
async function signIn(page: Page, user: SampleUser) {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access_token = `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: user.id, role: 'authenticated', aud: 'authenticated', exp: 4102444800 })}.sample`;
  const session = { access_token, token_type: 'bearer', expires_in: 31536000, expires_at: 4102444800, refresh_token: `refresh-${user.id}`, user };
  await page.context().addCookies([{ name: 'sb-127-auth-token', value: `base64-${part(session)}`, domain: 'localhost', path: '/' }]);
}

const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true }).first();
const portfolio = (page: Page) => heading(page, 'Portfolio');
const signOut = (page: Page) => page.getByRole('menuitem', { name: 'Sign out' });
/** The button is drawn before it works, so it is pressed until the menu opens. */
const openMenu = (page: Page) =>
  expect(async () => {
    if (!(await signOut(page).isVisible())) await page.getByRole('button', { name: 'Account menu' }).first().click();
    await expect(signOut(page)).toBeVisible({ timeout: 2_000 });
  }).toPass();

async function signOutFromPortfolio(page: Page) {
  await signIn(page, FIRST);
  await page.goto('/portfolio');
  await expect(portfolio(page)).toBeVisible();
  await openMenu(page);
  await signOut(page).click();
  await expect(page).toHaveURL(/\/welcome$/);
}

test('Back after Sign out opens the welcome page', async ({ page }) => {
  await signOutFromPortfolio(page);
  await page.goBack();
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(portfolio(page)).toHaveCount(0);
  await page.goForward();
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(portfolio(page)).toHaveCount(0);
});

/**
 * A slow connection. The router moves to the welcome page, and drops the pages it kept, only once its answers are in.
 * Here they never come, so Back is pressed while it still has the Watchlist opened before.
 */
async function backBeforeTheAnswer(page: Page) {
  await signIn(page, FIRST);
  await page.goto('/watchlist');
  await expect(heading(page, 'Watchlist')).toBeVisible();
  await openMenu(page);
  await page.keyboard.press('Escape');
  await page.evaluate(() => void Object.assign(window, { samePage: true }));
  await page.locator('a[href="/portfolio"]:visible').first().click();
  await expect(portfolio(page)).toBeVisible();
  // Still one page to the browser, so Back is the router's to answer.
  expect(await page.evaluate(() => 'samePage' in window)).toBe(true);
  await openMenu(page);
  await page.route(/[?&]_rsc=/, () => {});
  await signOut(page).click();
  await expect.poll(() => page.evaluate(() => document.cookie.includes('sb-127-auth-token'))).toBe(false);
  await page.evaluate(() => history.back());
}

test('Back opens the welcome page while Sign out waits on a slow connection', async ({ page }) => {
  await backBeforeTheAnswer(page);
  await expect(page).toHaveURL(/\/welcome$/);
  await expect(heading(page, 'Watchlist')).toHaveCount(0);
});

test('the control: the router alone shows the page it kept', async ({ page }) => {
  await page.addInitScript(() => {
    const add = window.addEventListener.bind(window) as (...all: unknown[]) => void;
    window.addEventListener = ((type: string, run: unknown, options?: { capture?: boolean }) => {
      if (type !== 'popstate' || !options?.capture) add(type, run, options);
    }) as typeof window.addEventListener;
  });
  await backBeforeTheAnswer(page);
  await expect(page).toHaveURL(/\/watchlist$/);
  await expect(heading(page, 'Watchlist')).toBeVisible();
});

/** Values as they were stored before each account had its own. */
const seed = (page: Page, email?: string) =>
  page.addInitScript((address) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'Earlier Reader', ...(address ? { email: address } : {}) }));
    localStorage.setItem('lyra.account.ai', JSON.stringify({ mode: 'byo', provider: 'openai', apiKey: 'sample-earlier-key', model: '' }));
  }, email);
const stored = (page: Page) => page.evaluate(() => JSON.stringify({ ...localStorage }));

// The name every sample account holds in rows.json.
const ON_THE_ACCOUNT = 'Sample Reader';

test('a name saved before each account had its own moves to the account with the same email', async ({ page }) => {
  const name = page.locator('#acct-name');
  await signIn(page, FIRST);
  await seed(page, FIRST.email);
  await page.goto('/account/profile');
  await expect(name).toHaveValue('Earlier Reader');
  await signIn(page, SECOND);
  await page.reload();
  await expect(name).toHaveValue(ON_THE_ACCOUNT);
});

test('a name saved before that with no email is shown to nobody, and the account fills its own', async ({ page }) => {
  const name = page.locator('#acct-name');
  await signIn(page, FIRST);
  await seed(page);
  await page.goto('/account/profile');
  await expect(name).toHaveValue(ON_THE_ACCOUNT);
  await page.context().clearCookies();
  await page.goto('/welcome');
  const left = JSON.parse(await stored(page)) as Record<string, string>;
  expect(left['lyra.account.profile']).toBeUndefined();
  expect(JSON.stringify(left)).not.toContain('sample-earlier-key');
});

test('each account finds its own name on this device', async ({ page }) => {
  const name = page.locator('#acct-name');
  await signIn(page, FIRST);
  await page.goto('/account/profile');
  await expect(name).toHaveValue(ON_THE_ACCOUNT);
  await name.fill('First Reader');
  await page.getByRole('button', { name: /^Save/ }).first().click();
  await expect.poll(() => stored(page)).toContain('First Reader');
  await page.reload();
  await expect(name).toHaveValue('First Reader');
  await signIn(page, SECOND);
  await page.reload();
  await expect(name).toHaveValue(ON_THE_ACCOUNT);
  await signIn(page, FIRST);
  await page.reload();
  await expect(name).toHaveValue('First Reader');
});
