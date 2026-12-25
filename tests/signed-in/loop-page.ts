import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { STAND_IN } from '../../playwright.signed-in.config';
import { expect } from '../e2e/support';
// @ts-expect-error a plain Node file, loaded as it is before the app's server starts
import day from './fixed-day.cjs';

type SampleUser = { id: string; email: string };
/**
 * The loop's reader, who keeps Australian dollars; one who keeps US dollars, the only account that can log a US buy; one
 * for whom Lyra has priced KO and NVDA as well, so Plan opens on its list; and one who follows five trades to their results.
 */
export const { users: [READER, DOLLARS, PLANNER, FOLLOWER] } = JSON.parse(readFileSync(join(__dirname, 'loop-rows.json'), 'utf8')) as { users: SampleUser[] };
export const IDEA: string = day.IDEA;

/** The sample rows as they began, on the fixed day. */
export async function startAgain({ page }: { page: Page }) {
  expect((await fetch(`${STAND_IN}/start-again`, { method: 'POST' })).ok).toBe(true);
  await page.clock.setFixedTime(new Date(day.STARTS_AT));
  // The first-visit tour would cover Home. It has its own tests.
  await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
}

/** The made-up session the stand-in reads back, as pictures.shots.ts makes it. */
export async function signIn(page: Page, user: SampleUser = READER) {
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const access_token = `${part({ alg: 'none', typ: 'JWT' })}.${part({ sub: user.id, role: 'authenticated', aud: 'authenticated', exp: 4102444800 })}.sample`;
  const session = { access_token, token_type: 'bearer', expires_in: 31536000, expires_at: 4102444800, refresh_token: `refresh-${user.id}`, user };
  await page.context().addCookies([{ name: 'sb-127-auth-token', value: `base64-${part(session)}`, domain: 'localhost', path: '/' }]);
}

/** From this width Home is two columns. Crossing it builds Home's cards again, which closes a sheet opened from one. */
const TWO_COLUMNS = 1100;

/**
 * What a phone shows at each width, as the page stands. The phone project is Safari's engine and the laptop one Chromium.
 * `keepsLayout` is for a part of Home that would not survive the change between one column and two: on a laptop it is
 * then one picture, at the laptop's own width.
 */
export async function pictures(page: Page, info: TestInfo, name: string, { keepsLayout = false } = {}) {
  const before = page.viewportSize()!;
  if (keepsLayout && before.width >= TWO_COLUMNS) {
    await page.screenshot({ path: `signed-in-pictures/loop-pages/${info.project.name}/${name}-${before.width}.png`, animations: 'disabled' });
    return;
  }
  for (const width of [320, 375, 430]) {
    await page.setViewportSize({ width, height: 812 });
    await page.screenshot({ path: `signed-in-pictures/loop-pages/${info.project.name}/${name}-${width}.png`, animations: 'disabled' });
  }
  await page.setViewportSize(before);
}

/** Waits until the app has started on this part of the page. Typed or pressed sooner, an amount is wiped and a button does nothing (run 51686578103). */
export async function started(control: Locator) {
  await expect.poll(() => control.evaluate((element) => Object.keys(element).some((key) => key.startsWith('__reactProps')))).toBe(true);
}
