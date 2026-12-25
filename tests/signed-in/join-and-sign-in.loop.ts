import type { Page } from '@playwright/test';
import { STAND_IN } from '../../playwright.signed-in.config';
import { expect, test } from '../e2e/support';
import { startAgain, started } from './loop-page';

/**
 * A new reader joins and signs in through the app's own forms, in a real browser: Create account, the link from the
 * email, then Sign in with the PIN. Nothing puts a session in place for them. The sign-in service is the stand-in
 * (stand-in.mjs, makeJoining), which sends no email: the test reads the link it would have carried. The reader is made up.
 */
test.beforeEach(startAgain);

const PIN = '246813';
const box = (page: Page, name: string) => page.locator(`input[name="${name}"]`);
/** Who the app's server says is signed in, asked with this browser's own cookies. Nobody: null. */
async function signedInAs(page: Page): Promise<string | null> {
  const answer = await page.request.get('/api/account');
  if (!answer.ok()) return null;
  return ((await answer.json()) as { account?: { email?: string | null } }).account?.email ?? null;
}

test('a new reader joins through the form, opens the emailed link once, and signs in with their PIN', async ({ page }, info) => {
  const email = `joining-${info.project.name}@example.test`;

  // Create account, as a visitor.
  await page.goto('/auth/signup');
  const create = page.getByRole('button', { name: 'Create account', exact: true });
  await started(create);
  await box(page, 'firstName').fill('Sam');
  await box(page, 'lastName').fill('Sample');
  await box(page, 'email').fill(email);
  await box(page, 'pin').fill(PIN);
  await create.click();
  await expect(page.getByText('Check your email.').first()).toBeVisible();
  // Joining alone signs nobody in.
  expect(await signedInAs(page)).toBeNull();

  // The link from the email: it comes back to the app's own address with a code, and the app lets them in.
  const { link } = (await (await fetch(`${STAND_IN}/sent-link?email=${encodeURIComponent(email)}`)).json()) as { link: string };
  await page.goto(link);
  // A new account has not set up yet, so it is taken to setup. A visitor would be sent to the welcome page.
  await expect(page).toHaveURL(/\/onboarding/);
  expect(await signedInAs(page)).toBe(email);

  // Signed out of this browser, the same link does not work a second time, and says so where they can sign in.
  await page.context().clearCookies();
  await page.goto(link);
  await expect(page).toHaveURL(/\/auth\/login\?error=confirm_failed$/);
  await expect(page.getByText('That link did not work.').first()).toBeVisible();
  expect(await signedInAs(page)).toBeNull();

  // Sign in: the wrong PIN is refused, the right one lets them in.
  const signIn = page.getByRole('button', { name: 'Sign in', exact: true });
  await started(signIn);
  await box(page, 'email').fill(email);
  await box(page, 'pin').fill('111111');
  await signIn.click();
  await expect(page.getByText('That email and PIN do not match.').first()).toBeVisible();
  expect(await signedInAs(page)).toBeNull();
  await box(page, 'pin').fill(PIN);
  await signIn.click();
  await expect(page).toHaveURL(/\/onboarding/);
  expect(await signedInAs(page)).toBe(email);
});

test('a link with no code says it was incomplete', async ({ page }) => {
  await page.goto('/auth/callback');
  await expect(page).toHaveURL(/\/auth\/login\?error=missing_code$/);
  await expect(page.getByText('That link was incomplete.').first()).toBeVisible();
});
