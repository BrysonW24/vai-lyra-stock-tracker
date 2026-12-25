import type { Page } from '@playwright/test';
import { STAND_IN, UPDATES } from '../../playwright.signed-in.config';
import { expect, expectNoCrash, test } from '../e2e/support';
import { reader, signIn, type SampleUser } from './session';
// @ts-expect-error a plain Node file, loaded as it is before the app's server starts
import day from './updates-day.cjs';

/**
 * Pictures of Updates as one read, for a person to set beside updates-one-read-b-v3.html, and the one thing a
 * picture cannot be trusted for: that pressing "Explain these facts" opens the checked explanation above the pulse.
 *
 * They are taken from a copy of the app of their own (UPDATES in playwright.signed-in.config.ts): one made-up
 * published read (updates-rows.mjs) in a made-up shared store, on one fixed day with made-up prices
 * (updates-day.cjs). So the pictures are the same every run and no other screen's picture changes. The folder:
 *   signed-in-pictures/updates-one-read/<state>-<width>-<theme>.png   the whole length of the page
 * Safari's engine keeps the same folder under signed-in-pictures/safari.
 *
 * One after another, never side by side: the last test takes the store away, and the read it shows is the one this
 * copy of the app loaded in the tests before it.
 */
test.describe.configure({ mode: 'serial' });

const WIDTHS = [320, 375, 1280];
const THEMES = ['light', 'dark'] as const;
const HOLDER = reader('alerts-reader@example.test');
/** A reader with no holding and no watched name. */
const NO_NAMES = reader('new-reader@example.test');

const safari = (page: Page) => page.context().browser()?.browserType().name() === 'webkit';
const fileFor = (page: Page, name: string) => `${safari(page) ? 'signed-in-pictures/safari' : 'signed-in-pictures'}/updates-one-read/${name}.png`;
const card = (page: Page, name: string) => page.getByRole('region', { name, exact: true });

/** Open Updates as a reader on the fixed day, and wait until nothing on it is still an outline. */
async function openUpdates(page: Page, user: SampleUser, width: number, theme: (typeof THEMES)[number], { wait = true } = {}) {
  await page.setViewportSize({ width, height: width < 700 ? 812 : 900 });
  await page.clock.setFixedTime(new Date(day.STARTS_AT));
  await page.addInitScript((chosen) => {
    window.localStorage.setItem('lyra-theme', chosen);
    window.localStorage.setItem('lyra.tourSeen', 'true');
  }, theme);
  await signIn(page, user);
  const response = await page.goto(`${UPDATES}/updates`);
  expect(response?.status(), '/updates answered with an error').toBeLessThan(400);
  expect(new URL(page.url()).pathname, '/updates sent the signed-in reader somewhere else').toBe('/updates');
  if (wait) await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined);
  await expectNoCrash(page);
  if (safari(page)) await page.addStyleTag({ content: '::-webkit-scrollbar { display: none; }' });
}

/** Every part that loads behind the page has arrived: no outline is left. */
const settled = (page: Page) => expect(page.locator('[data-one-read] [data-outline]')).toHaveCount(0, { timeout: 20_000 });

async function shoot(page: Page, name: string) {
  const length = await page.evaluate(() => document.documentElement.scrollHeight);
  const { width, height } = page.viewportSize()!;
  if (length > height) await page.setViewportSize({ width, height: length });
  await page.screenshot({ path: fileFor(page, name), fullPage: true });
}

for (const width of WIDTHS) {
  for (const theme of THEMES) {
    test(`updates as one read: the day at ${width} in ${theme}`, async ({ page }) => {
      await openUpdates(page, HOLDER, width, theme);
      // In the order of a read.
      for (const name of ['Pulse', 'Your names', 'Worth a look', 'By group']) await expect(card(page, name)).toBeVisible();
      await expect(card(page, 'Pulse')).toContainText('More fell than rose.');
      await expect(card(page, 'Pulse')).toContainText('Cloud led lower.');
      await expect(card(page, 'Worth a look')).toContainText('1 new strong setup');
      await expect(card(page, 'Worth a look')).toContainText('What could go wrong');
      await settled(page);
      // One column on a phone; on a laptop the read is in two, so some card sits to the right of the pulse.
      // Two fixed stacks: the pulse leads the left one, Worth a look the right.
      const lefts = await page.locator('[data-one-read] > *').evaluateAll((cards) => cards.map((each) => Math.round(each.getBoundingClientRect().left)));
      expect(new Set(lefts).size, `the cards' left edges at ${width}: ${lefts.join(', ')}`).toBe(width >= 1280 ? 2 : 1);
      await shoot(page, `day-${width}-${theme}`);
    });
  }
}

for (const width of [375, 1280]) {
  test(`updates as one read: Explain these facts opens the checked explanation above the pulse at ${width}`, async ({ page }) => {
    await openUpdates(page, HOLDER, width, 'light');
    await settled(page);
    await expect(card(page, 'Checked explanation')).toHaveCount(0);
    await page.getByRole('button', { name: 'Explain these facts' }).click();
    const explained = card(page, 'Checked explanation');
    await expect(explained).toBeVisible();
    await expect(explained).toContainText('More names fell than rose.');
    await expect(explained).toContainText('Your holdings and watchlist were not sent');
    expect((await explained.boundingBox())!.y).toBeLessThan((await card(page, 'Pulse').boundingBox())!.y);
    // Asked once: the button goes, and the full read is still one tap away.
    await expect(page.getByRole('button', { name: 'Explain these facts' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Open the full read' })).toBeVisible();
    await shoot(page, `explained-${width}-light`);
  });
}

for (const width of [375, 1280]) {
  test(`updates as one read: the cards above the story cards hold still while they load, at ${width}`, async ({ page }) => {
    // The story cards wait on one reply. It is held here, so the page can be measured as it first shows.
    let release!: () => void;
    const held = new Promise<void>((done) => { release = done; });
    await page.route('**/api/market-story', async (route) => {
      await held;
      await route.continue();
    });
    await openUpdates(page, HOLDER, width, 'light', { wait: false });
    const places = async () => {
      const boxes = await Promise.all(['Worth a look', 'By group'].map((name) => card(page, name).boundingBox()));
      return boxes.map((box) => `${Math.round(box!.x)},${Math.round(box!.y)}`);
    };
    // First paint, for this check: the setup's own closes are in and the story cards are still outlines.
    await expect(card(page, 'Worth a look').locator('[aria-busy]')).toHaveCount(0);
    await expect(card(page, 'Where sources agree').locator('[data-outline]').first()).toBeVisible();
    const first = await places();
    release();
    await settled(page);
    expect(await places(), 'Worth a look and By group moved once the story cards arrived').toEqual(first);
  });
}

test('updates as one read: a reader with no names is offered one row to add one, at 375', async ({ page }) => {
  await openUpdates(page, NO_NAMES, 375, 'light');
  await expect(card(page, 'Your names')).toContainText('Add a holding or a watched name');
  await expect(card(page, 'Your names').getByRole('link', { name: 'Add a name' })).toBeVisible();
  await settled(page);
  await shoot(page, 'no-names-375-light');
});

test('updates as one read: with the store away it keeps the last figures and offers Try again, at 375', async ({ page }) => {
  expect((await fetch(`${STAND_IN}/store-away?on=1`)).ok).toBe(true);
  try {
    await openUpdates(page, HOLDER, 375, 'light');
    // Filtered by its words: the page has other things that announce themselves.
    await expect(page.getByRole('alert').filter({ hasText: "Today's read is unavailable right now." })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    // The figures this copy of the app loaded before are still drawn.
    await expect(card(page, 'Pulse')).toContainText('More fell than rose.');
    await shoot(page, 'store-away-375-light');
  } finally {
    await fetch(`${STAND_IN}/store-away?on=0`);
  }
});
