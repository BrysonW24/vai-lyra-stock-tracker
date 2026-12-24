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

const portfolio = (page: Page) => page.getByRole('heading', { name: 'Portfolio', exact: true }).first();
async function signOutFromPortfolio(page: Page) {
  await signIn(page, FIRST);
  await page.goto('/portfolio');
  await expect(portfolio(page)).toBeVisible();
  await page.getByRole('button', { name: 'Account menu' }).first().click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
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

test('the control: Back left to the router', async ({ page }) => {
  await page.addInitScript(() => {
    const add = window.addEventListener.bind(window) as (...all: unknown[]) => void;
    window.addEventListener = ((type: string, run: unknown, options?: { capture?: boolean }) => {
      if (type !== 'popstate' || !options?.capture) add(type, run, options);
    }) as typeof window.addEventListener;
  });
  await signOutFromPortfolio(page);
  await page.goBack();
  await expect(portfolio(page)).toBeVisible();
});

test('a name saved before each account had its own moves to the account with the same email', async ({ page }) => {
  const name = page.locator('#acct-name');
  await signIn(page, FIRST);
  await page.addInitScript((email) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('lyra.account.profile', JSON.stringify({ displayName: 'Earlier Reader', email }));
  }, FIRST.email);
  await page.goto('/account/profile');
  await expect(name).toHaveValue('Earlier Reader');
  await signIn(page, SECOND);
  await page.reload();
  await expect(name).toHaveValue('');
});

test('each account finds its own name on this device', async ({ page }) => {
  const name = page.locator('#acct-name');
  await signIn(page, FIRST);
  await page.goto('/account/profile');
  await name.fill('Sample Reader');
  await page.getByRole('button', { name: /^Save/ }).first().click();
  await page.reload();
  await expect(name).toHaveValue('Sample Reader');
  await signIn(page, SECOND);
  await page.reload();
  await expect(name).toHaveValue('');
  await signIn(page, FIRST);
  await page.reload();
  await expect(name).toHaveValue('Sample Reader');
});
