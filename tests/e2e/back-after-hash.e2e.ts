import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * Back and Forward after a plain # link: Skip to content, the contents of Privacy and Terms, the Telegram guide.
 * The browser makes that history entry itself, and Next.js ignored a Back to it: the address changed and the
 * old page stayed up. Runs in Chromium and WebKit, whose history differs.
 */
test.beforeEach(async ({ page }) => {
  await asReturningVisitor(page);
});

/** Opens an address and marks the document, so a test can tell the app moving from the page loading again. */
async function open(page: Page, address: string) {
  await page.goto(address);
  // React puts its own keys on a node once it has taken it over: before that the app's Back is not listening.
  await page.waitForFunction(() => Object.keys(document.querySelector('main') ?? {}).some((key) => key.startsWith('__react')));
  await page.evaluate(() => { (window as unknown as { sameLoad?: boolean }).sameLoad = true; });
}
const sameLoad = (page: Page) => page.evaluate(() => (window as unknown as { sameLoad?: boolean }).sameLoad === true);
const title = (page: Page, name: string) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
const at = (page: Page, address: string) => expect.poll(() => { const { pathname, hash } = new URL(page.url()); return pathname + hash; }).toBe(address);
const contents = (page: Page, name: string) => page.getByRole('navigation', { name: 'On this page' }).getByRole('link', { name });
const other = (page: Page, name: string) => page.getByRole('navigation', { name: 'Other pages' }).getByRole('link', { name });

test('after Skip to content and a link, Back brings the page back and Forward goes on again', async ({ page }) => {
  await open(page, '/radar');
  await title(page, "Today's scan");
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await skip.focus();
  await page.keyboard.press('Enter');
  await at(page, '/radar#main');
  // The keyboard is on the content, and stays there.
  await expect(page.locator('main#main')).toBeFocused();

  await page.getByRole('link', { name: 'Lyra home' }).first().click();
  await at(page, '/');
  await expect(page.getByRole('heading', { level: 1, name: "Today's scan" })).toHaveCount(0);

  await page.goBack();
  await at(page, '/radar#main');
  await title(page, "Today's scan");
  await page.goForward();
  await at(page, '/');
  await expect(page.getByRole('heading', { level: 1, name: "Today's scan" })).toHaveCount(0);
  expect(await sameLoad(page)).toBe(true);
});

test('after two contents links on Privacy, one pressed twice, every step Back and Forward shows its own page', async ({ page }) => {
  await open(page, '/privacy');
  await contents(page, 'Your rights').click();
  await at(page, '/privacy#your-rights');
  await expect(page.getByRole('heading', { level: 2, name: 'Your rights' })).toBeInViewport();
  await contents(page, 'What we do not collect').click();
  await contents(page, 'What we do not collect').click();
  await at(page, '/privacy#what-we-do-not-collect');
  await other(page, 'Terms of Service').click();
  await title(page, 'Terms of Service');

  await page.goBack();
  await at(page, '/privacy#what-we-do-not-collect');
  await title(page, 'Privacy Policy');
  await page.goBack();
  await at(page, '/privacy#your-rights');
  await expect(page.getByRole('heading', { level: 2, name: 'Your rights' })).toBeInViewport();
  await page.goBack();
  await at(page, '/privacy');
  await title(page, 'Privacy Policy');

  await page.goForward();
  await page.goForward();
  await at(page, '/privacy#what-we-do-not-collect');
  await page.goForward();
  await at(page, '/terms');
  await title(page, 'Terms of Service');
  expect(await sameLoad(page)).toBe(true);
});

test('the Telegram guide comes back on the part it was left on', async ({ page }) => {
  await open(page, '/telegram');
  const part = page.getByRole('navigation', { name: 'Setup type' }).getByRole('link', { name: 'Commands' });
  await part.click();
  await at(page, '/telegram#commands');
  await expect(part).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: 'Lyra home' }).first().click();
  await expect(part).toHaveCount(0);

  await page.goBack();
  await at(page, '/telegram#commands');
  await expect(part).toHaveAttribute('aria-current', 'page');
  await page.goForward();
  await expect(part).toHaveCount(0);
  expect(await sameLoad(page)).toBe(true);
});

test('a copied # link opens at its section, and Back returns to it', async ({ page }) => {
  await open(page, '/privacy#your-rights');
  await expect(page.getByRole('heading', { level: 2, name: 'Your rights' })).toBeInViewport();
  await other(page, 'Terms of Service').click();
  await title(page, 'Terms of Service');
  await page.goBack();
  await at(page, '/privacy#your-rights');
  await title(page, 'Privacy Policy');
});
