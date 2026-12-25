import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '../e2e/support';

/**
 * The whole loop, as one signed-in person walks it in the real app: an idea, two taps, saved, then found on Track Record.
 * The server's own code prices the order, checks it, saves it and reads it back. Only the database is a stand-in, and
 * it keeps the buy (stand-in.mjs). The share's price is whatever the price source answers during the run, so nothing
 * here names a figure: what the sheet offers is what must be bought, and what is bought is what must be found.
 */
type SampleUser = { id: string; email: string };
const { users } = JSON.parse(readFileSync(join(__dirname, 'rows.json'), 'utf8')) as { users: SampleUser[] };
const person = users.find((user) => user.email === 'trying-reader@example.test')!;

test('an idea is tried with pretend money in two taps and found on Track Record', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  // The made-up session the stand-in reads back, as pictures.shots.ts makes it.
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access_token = `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: person.id, role: 'authenticated', aud: 'authenticated', exp: 4102444800 })}.sample`;
  const session = { access_token, token_type: 'bearer', expires_in: 31536000, expires_at: 4102444800, refresh_token: `refresh-${person.id}`, user: person };
  await page.context().addCookies([{ name: 'sb-127-auth-token', value: `base64-${part(session)}`, domain: 'localhost', path: '/' }]);

  const addresses: string[] = [];
  page.on('request', (request) => addresses.push(request.url()));
  await page.goto('/plan');
  // The first tap.
  await page.getByRole('button', { name: 'Try it with pretend money' }).click();
  const sheet = page.getByRole('dialog', { name: 'Try it with pretend money' });
  const buy = sheet.getByRole('button', { name: /^Buy \d+ with pretend money$/ });
  await expect(buy).toBeEnabled({ timeout: 45_000 });
  await expect(sheet.getByText('What could go wrong')).toBeVisible();
  await expect(sheet.getByText('No real money and no real order.')).toBeVisible();
  const shares = /\d+/.exec((await buy.textContent()) ?? '')![0];
  // This reader's practice account is in US dollars and so is the share, so the sheet says no money is changed.
  const exchange = sheet.getByText('Priced in US dollars, so there is no exchange.');
  await expect(exchange).toBeVisible();
  await exchange.scrollIntoViewIfNeeded();
  mkdirSync('signed-in-pictures/pretend-trade', { recursive: true });
  await page.screenshot({ path: 'signed-in-pictures/pretend-trade/no-exchange-375.png' });

  // The second.
  await buy.click();
  await expect(sheet.getByText(`${shares} KO bought with pretend money`)).toBeVisible({ timeout: 45_000 });
  await expect(sheet.getByText('After 5 trading days')).toBeVisible();
  mkdirSync('signed-in-pictures/pretend-trade', { recursive: true });
  await page.screenshot({ path: 'signed-in-pictures/pretend-trade/bought-375.png' });

  // And there it is, with no name in the address on the way.
  await sheet.getByRole('link', { name: 'See it in Track Record' }).click();
  await expect(page).toHaveURL(/\/track-record#pretend-trades$/);
  await expect(page.getByText('1 idea kept')).toBeVisible();
  const kept = page.getByRole('list', { name: 'Your pretend trades, newest first' });
  await expect(kept.getByText('KO', { exact: true }).first()).toBeVisible();
  await page.screenshot({ path: 'signed-in-pictures/pretend-trade/found-375.png' });
  expect(addresses.filter((address) => new URL(address).pathname.startsWith('/api/trading/')).filter((address) => /KO/.test(address))).toEqual([]);
});
