import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';

const { users } = JSON.parse(readFileSync('tests/signed-in/rows.json', 'utf8')) as { users: { id: string; email: string }[] };
const user = users.find(({ email }) => email === 'alerts-reader@example.test')!;
/** The sample reader's made-up sign-in. `ends` in the past is one that has to be renewed. */
export async function signIn(page: Page, ends = 4102444800) {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access_token = `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: user.id, role: 'authenticated', aud: 'authenticated', exp: ends })}.sample`;
  const session = { access_token, token_type: 'bearer', expires_in: 3600, expires_at: ends, refresh_token: `refresh-${user.id}`, user };
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
  await page.context().addCookies([{ name: 'sb-127-auth-token', value: `base64-${part(session)}`, domain: 'localhost', path: '/' }]);
}
export const ready = (page: Page) => page.waitForFunction(() => Object.keys(document.querySelector('main') ?? {}).some((key) => key.startsWith('__react')));
