import { type Page } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * What is open on the Connections map and on Findings is in the address (?inv=), and no page reads it on the
 * server. So a tap needs nothing from the server. A router move to the page it is already on asked for that page
 * a second time and kept the old address until it came, and now and then it never did (21 Dec 2026). Here the
 * second copy is never sent at all, so a tap that waits for it fails every time.
 */
test.use({ viewport: { width: 375, height: 812 } });

/** From now on the server never answers a second read of `path`. The list is every read that asked for something opened. */
async function neverSendAgain(page: Page, path: string): Promise<string[]> {
  const asked: string[] = [];
  await page.route(
    (url) => url.pathname === path && url.searchParams.has('_rsc'),
    (route) => {
      const { searchParams } = new URL(route.request().url());
      if (searchParams.has('inv')) asked.push(searchParams.get('inv')!);
    },
  );
  return asked;
}

const title = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const drawer = (page: Page) => page.getByRole('dialog', { name: 'Investigation detail' });
const opened = (page: Page) => new URL(page.url()).searchParams.get('inv');

test('a name on the map opens with no second read of the page, and Back and Forward step through what was opened', async ({ page, problems }) => {
  await asReturningVisitor(page);
  await page.goto('/graph');
  const name = page.locator('g[data-node="XVOX1"]');
  await name.click();
  await expect(name).toHaveAttribute('aria-pressed', 'true');
  const asked = await neverSendAgain(page, '/graph');

  // From part way down the page, the name opens at its top at once: the page's own smooth scrolling would slide there.
  await page.evaluate(() => {
    window.scrollTo({ top: 120, behavior: 'instant' });
    const seen: number[] = [];
    Object.assign(window, { seenAt: seen });
    new MutationObserver(() => {
      if (document.querySelector('h1')?.textContent === 'Example Voice Systems') requestAnimationFrame(() => seen.push(window.scrollY));
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await page.getByRole('region', { name: 'Selected name' }).getByRole('button').click();
  await expect(title(page, 'Example Voice Systems')).toBeVisible();
  expect(opened(page)).toBe('company:XVOX1');
  await expect.poll(() => page.evaluate(() => (window as unknown as { seenAt: number[] }).seenAt[0])).toBe(0);

  await page.getByRole('region', { name: 'What Example Voice Systems links to' }).getByRole('button').first().click();
  await expect(drawer(page)).toBeVisible();
  expect(opened(page)).toBe('company:XVOX1~theme:theme:ai-voice');

  await page.goBack();
  await expect(drawer(page)).toHaveCount(0);
  await expect(title(page, 'Example Voice Systems')).toBeVisible();
  expect(opened(page)).toBe('company:XVOX1');
  await page.goBack();
  await expect(title(page, 'Connections map')).toBeVisible();
  expect(opened(page)).toBeNull();

  await page.goForward();
  await expect(title(page, 'Example Voice Systems')).toBeVisible();
  await page.goForward();
  await expect(drawer(page)).toBeVisible();
  expect(opened(page)).toBe('company:XVOX1~theme:theme:ai-voice');

  expect(asked).toEqual([]);
  expect(problems).toEqual([]);
});

test('a finding opens with no second read of the page, and Back and Forward close and open it', async ({ page, problems }) => {
  await asReturningVisitor(page);
  await page.goto('/findings');
  // The chip answers only once the page is live, so the tap below is never sent to a page that cannot hear it.
  const chip = page.getByRole('group', { name: 'Findings' }).getByRole('button').nth(1);
  await expect(async () => {
    await chip.click();
    await expect(chip).toHaveAttribute('aria-pressed', 'true', { timeout: 500 });
  }).toPass();
  const asked = await neverSendAgain(page, '/findings');

  await page.getByRole('main').locator('li button').first().click();
  await expect(drawer(page)).toBeVisible();
  const finding = opened(page);
  expect(finding).toMatch(/^finding:/);

  await page.goBack();
  await expect(drawer(page)).toHaveCount(0);
  expect(opened(page)).toBeNull();
  await page.goForward();
  await expect(drawer(page)).toBeVisible();
  expect(opened(page)).toBe(finding);

  expect(asked).toEqual([]);
  expect(problems).toEqual([]);
});

test('a shared link opens what it names on the first load, and closing it leaves the page', async ({ page, problems }) => {
  await asReturningVisitor(page);
  await page.goto('/graph?inv=company%3AXVOX1');
  await expect(title(page, 'Example Voice Systems')).toBeVisible();
  await page.getByRole('main').getByRole('button', { name: 'Back' }).click();
  await expect(title(page, 'Connections map')).toBeVisible();
  expect(opened(page)).toBeNull();

  await page.goto('/findings?inv=finding%3AXVOX1-example');
  await expect(drawer(page).getByRole('heading', { name: 'XVOX1 surfaced on AI voice-infrastructure theme fit' })).toBeVisible();
  await drawer(page).getByRole('button', { name: 'Back' }).click();
  await expect(drawer(page)).toHaveCount(0);
  await expect(page.getByRole('main').locator('li button').first()).toBeVisible();
  expect(opened(page)).toBeNull();

  expect(problems).toEqual([]);
});
