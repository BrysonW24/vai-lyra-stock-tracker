import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from '@playwright/test';

/** The sample readers of rows.json, and how a test signs in as one. Nobody here is real. */
export type SampleUser = { id: string; email: string };
const ROWS = JSON.parse(readFileSync(join(__dirname, 'rows.json'), 'utf8')) as { users: SampleUser[] };
export const reader = (email: string) => ROWS.users.find((user) => user.email === email)!;

/**
 * The made-up session, in the shape the stand-in reads it back (tests/signed-in/stand-in.mjs, tokenFor and
 * sessionFor): a token of three parts that nothing can verify, naming the sample reader.
 */
function sessionFor(user: SampleUser) {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access_token = `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: user.id, role: 'authenticated', aud: 'authenticated', exp: 4102444800 })}.sample`;
  return { access_token, token_type: 'bearer', expires_in: 31536000, expires_at: 4102444800, refresh_token: `refresh-${user.id}`, user };
}

/** The cookie the app reads its session from. Its name comes from the stand-in's address (127.0.0.1). */
export async function signIn(page: Page, user: SampleUser) {
  const value = `base64-${Buffer.from(JSON.stringify(sessionFor(user))).toString('base64url')}`;
  await page.context().addCookies([{ name: 'sb-127-auth-token', value, domain: 'localhost', path: '/' }]);
}
