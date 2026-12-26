import type { Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * Back and Forward after a plain # link: Skip to content, a link to a section of Privacy, the Telegram guide.
 * The browser makes that history entry itself, and Next.js ignored a Back to it: the address changed and the
 * old page stayed up. Runs in Chromium and WebKit, whose history differs.
 */
// A pass on a second try would hide a fault that comes and goes: here one failure is a failure, and keeps its trace.
test.describe.configure({ retries: 0 });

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
/** The browser has put the reader back and stopped moving: away from the top, at one place for twenty frames running. */
const settled = (page: Page) => page.evaluate(() => new Promise<void>((done) => {
  let last = -1; let still = 0;
  const look = () => { still = scrollY > 0 && scrollY === last ? still + 1 : 0; last = scrollY; if (still >= 20) done(); else requestAnimationFrame(look); };
  look();
}));
const other = (page: Page, name: string) => page.getByRole('navigation', { name: 'Other pages' }).getByRole('link', { name });

// Ten times over: this one failed once on GitHub and passed on its second try, when a link was pressed soon after.
for (let run = 1; run <= 10; run += 1) test(`after Skip to content and a link, Back brings the page back and Forward goes on again (${run} of 10)`, async ({ page }) => {
  await open(page, '/radar');
  await title(page, "Today's scan");
  const skip = page.getByRole('link', { name: 'Skip to content' });
  await skip.focus();
  await page.keyboard.press('Enter');
  await at(page, '/radar#main');
  // The keyboard is on the content, and stays there.
  await expect(page.locator('main#main')).toBeFocused();

  // Home has arrived before Back is pressed. Back while a page is still loading is a separate fault, of Next.js itself.
  await page.getByRole('link', { name: 'Lyra home' }).first().click();
  await at(page, '/');
  await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeAttached();
  await expect(page.getByRole('heading', { level: 1, name: "Today's scan" })).toHaveCount(0);

  await page.goBack();
  await at(page, '/radar#main');
  await title(page, "Today's scan");
  await page.goForward();
  await at(page, '/');
  await expect(page.getByRole('heading', { level: 1, name: "Today's scan" })).toHaveCount(0);
  expect(await sameLoad(page)).toBe(true);
});

/** The page has stopped moving: at one place for twenty frames running, the top included. */
const still = (page: Page) => page.evaluate(() => new Promise<void>((done) => {
  let last = -1; let same = 0;
  const look = () => { same = scrollY === last ? same + 1 : 0; last = scrollY; if (same >= 20) done(); else requestAnimationFrame(look); };
  look();
}));

// The top bar stays over the page, so a jump to the page's own top left the heading under it.
for (const width of [320, 375, 1280]) for (const [route, name] of [['/portfolio', 'Portfolio'], ['/radar', "Today's scan"]] as const) {
  test(`after Skip to content the page's heading is clear of the top bar: ${route} at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 700 });
    await open(page, route);
    await title(page, name);
    await page.getByRole('link', { name: 'Skip to content' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('main#main')).toBeFocused();
    await still(page);
    const heading = page.getByRole('heading', { level: 1, name });
    await expect(heading).toBeInViewport();
    const bar = await page.locator('header').first().evaluate((element) => element.getBoundingClientRect().bottom);
    expect(await heading.evaluate((element) => element.getBoundingClientRect().top)).toBeGreaterThanOrEqual(bar);
  });
}

/**
 * What the browser itself does with a contents list, on two plain pages with none of Lyra's code. Privacy had such a
 * list until its text was folded by its headings (legal-page-v3.html); this stays as the measure for any page that has one.
 */
test('on plain pages with no app, the same steps bring the reader back to the link they pressed', async ({ page }) => {
  const gap = '<div style="height:3000px"></div>';
  const plain = (body: string) => ({ contentType: 'text/html', body: `<!doctype html><meta name="viewport" content="width=device-width"><style>html{scroll-behavior:smooth}</style>${body}` });
  await page.route('**/plain/contents', (route) => route.fulfill(plain(`<h1>Contents</h1><nav><a href="#a">Part A</a> <a href="#b">Part B</a></nav>${gap}<h2 id="a">A</h2>${gap}<h2 id="b">B</h2>${gap}<a href="/plain/other">Other page</a>`)));
  await page.route('**/plain/other', (route) => route.fulfill(plain('<h1>Other</h1>')));
  await page.goto('/plain/contents');
  await page.getByRole('link', { name: 'Part A' }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'A' })).toBeInViewport();
  await page.getByRole('link', { name: 'Part B' }).click();
  await page.getByRole('link', { name: 'Part B' }).click();
  await at(page, '/plain/contents#b');
  await page.getByRole('link', { name: 'Other page' }).click();
  await title(page, 'Other');

  await page.goBack();
  await at(page, '/plain/contents#b');
  await settled(page);
  await page.goBack();
  await at(page, '/plain/contents#a');
  await expect(page.getByRole('link', { name: 'Part B' })).toBeInViewport();
  await expect(page.getByRole('heading', { level: 2, name: 'A' })).not.toBeInViewport();
});

test('the Telegram guide comes back on the part it was left on', async ({ page }) => {
  await open(page, '/telegram');
  const part = page.getByRole('navigation', { name: 'Setup type' }).getByRole('link', { name: 'Commands' });
  await part.click();
  await at(page, '/telegram#commands');
  await expect(part).toHaveAttribute('aria-current', 'page');
  await page.getByRole('link', { name: 'Lyra home' }).first().click();
  await expect(part).toHaveCount(0);
  // Fully arrived first: this is about the part of the guide, not about leaving a page while it still loads.
  await title(page, 'Which stocks are bouncing back?');

  await page.goBack();
  await at(page, '/telegram#commands');
  await expect(part).toHaveAttribute('aria-current', 'page');
  await page.goForward();
  await expect(part).toHaveCount(0);
  expect(await sameLoad(page)).toBe(true);
});

/**
 * Two # links on one app page, one pressed twice, then every step Back and Forward. These steps were walked on
 * Privacy's contents list until its text was folded by its headings; the guide's parts are the links of that kind now.
 */
test('after two parts of the Telegram guide, one pressed twice, every step Back and Forward shows its own part', async ({ page }) => {
  await open(page, '/telegram');
  const part = (name: string) => page.getByRole('navigation', { name: 'Setup type' }).getByRole('link', { name });
  const marked = (name: string) => expect(part(name)).toHaveAttribute('aria-current', 'page');
  await part('Alerts').click();
  await at(page, '/telegram#alerts');
  await marked('Alerts');
  await part('Commands').click();
  await part('Commands').click();
  await at(page, '/telegram#commands');
  await marked('Commands');
  await page.getByRole('link', { name: 'Lyra home' }).first().click();
  await expect(part('Commands')).toHaveCount(0);
  // Fully arrived first, as in the test above.
  await title(page, 'Which stocks are bouncing back?');

  await page.goBack();
  await at(page, '/telegram#commands');
  await marked('Commands');
  // The link pressed twice made one step, not two: the next Back is the part before it.
  await page.goBack();
  await at(page, '/telegram#alerts');
  await marked('Alerts');
  await expect(part('Commands')).not.toHaveAttribute('aria-current', 'page');
  expect(await sameLoad(page)).toBe(true);
  await page.goBack();
  await at(page, '/telegram');
  await expect(part('Alerts')).not.toHaveAttribute('aria-current', 'page');

  await page.goForward();
  await at(page, '/telegram#alerts');
  await marked('Alerts');
  await page.goForward();
  await at(page, '/telegram#commands');
  await marked('Commands');
  await page.goForward();
  await at(page, '/welcome');
  await expect(part('Commands')).toHaveCount(0);
  expect(await sameLoad(page)).toBe(true);
});

// Ten times over: it opened at the top about one run in five on GitHub, when the page finished loading before React
// showed its text. The browser had stopped looking for the section by then, so the page now brings the reader there.
for (let run = 1; run <= 10; run += 1) test(`a copied # link opens at its section, and Back returns to it (${run} of 10)`, async ({ page }) => {
  await open(page, '/privacy#your-rights');
  await expect(page.getByRole('heading', { level: 2, name: 'Your rights' })).toBeInViewport();
  // The text is folded by its headings: the section the link names is open, and only that one.
  await expect(page.locator('details[open]')).toHaveCount(1);
  await expect(page.locator('details#your-rights')).toHaveAttribute('open', '');
  await other(page, 'Terms of Service').click();
  await title(page, 'Terms of Service');
  await page.goBack();
  await at(page, '/privacy#your-rights');
  await title(page, 'Privacy Policy');
});
