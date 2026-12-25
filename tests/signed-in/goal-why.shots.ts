import { expect, expectNoCrash, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * Ahead of or behind the path, for a person to set beside goal-why-b-v3.html, in Chromium and Safari's engine.
 *   signed-in-pictures/goal-why/<engine>/<state>-<width>-<theme>.png   every state with the drawing's own figures
 *   signed-in-pictures/goal-why/<engine>/real-<screen>-<width>.png     Home's card and the page as sample readers get them
 * What a picture cannot be trusted for is checked: no sideways scroll, no word cut, and nothing pressable too small.
 */
const WIDTHS = [320, 375, 430, 1280];
const STATES = ['home-behind', 'home-ahead', 'home-lost', 'behind', 'ahead', 'fell', 'first-day', 'price-missing', 'months-missing', 'loading'];
const READERS = [
  { name: 'behind', user: reader('goal-behind-reader@example.test'), row: /Why you are behind/ },
  { name: 'ahead', user: reader('goal-ahead-reader@example.test'), row: /Why you are ahead(?! or)/ },
  // Set on today's date in UTC, so for part of the day it is already yesterday in Sydney.
  { name: 'first-day', user: reader('goal-set-reader@example.test'), row: /Why you are ahead or behind|You are on your path/ },
];

/** What does not fit in the pieces under test: a page that scrolls sideways, a figure or word cut short, a press under the floor. */
function faults([scope, floor]: [string, number]) {
  const found: string[] = [];
  const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (over > 0) found.push(`the page scrolls sideways by ${over}px`);
  for (const part of document.querySelectorAll<HTMLElement>(scope)) {
    const edge = part.getBoundingClientRect();
    for (const element of part.querySelectorAll<HTMLElement>('*')) {
      if (element.getClientRects().length === 0 || element.closest('.sr-only')) continue;
      const box = element.getBoundingClientRect();
      if (box.right > edge.right + 1) found.push(`${element.textContent} runs off its card`);
      if (element.children.length === 0 && getComputedStyle(element).overflowX !== 'visible' && element.scrollWidth > element.clientWidth + 1) found.push(`${element.textContent} is cut`);
      if (element.matches('a, button') && box.height < floor) found.push(`${element.textContent} is ${box.height.toFixed(1)} high`);
    }
  }
  return found;
}

for (const width of WIDTHS) {
  const height = width < 700 ? 812 : 900;
  const floor = width < 700 ? 44 : 24;
  for (const theme of ['light', 'dark'] as const) {
    test(`every state at ${width} in ${theme}`, async ({ page, browserName }) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript((chosen) => {
        window.localStorage.setItem('lyra.tourSeen', 'true');
        window.localStorage.setItem('lyra-theme', chosen);
      }, theme);
      await signIn(page, reader('goal-behind-reader@example.test'));
      await page.goto('/visual-library/goal-why');
      for (const state of STATES) {
        const drawn = page.locator(`[data-why-state="${state}"]`);
        await expect(drawn).toBeVisible();
        await drawn.screenshot({ path: `signed-in-pictures/goal-why/${browserName}/${state}-${width}-${theme}.png` });
      }
      expect(await page.evaluate(faults, ['[data-why-state]', floor] as [string, number])).toEqual([]);
      await expectNoCrash(page);
    });
  }

  for (const { name, user, row } of READERS) {
    test(`from Home to why for a reader who is ${name} at ${width}`, async ({ page, browserName }) => {
      const shot = (screen: string) => page.screenshot({ path: `signed-in-pictures/goal-why/${browserName}/real-${screen}-${name}-${width}.png`, fullPage: true });
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
      await signIn(page, user);
      await page.goto('/?goal=1');
      const opens = page.locator('#goal').getByRole('link', { name: row });
      await expect(opens).toBeVisible();
      await shot('home');
      await opens.click();
      await expect(page).toHaveURL(/\/goal\/why$/);
      await expect(page.getByRole('heading', { level: 1, name: row })).toBeVisible();
      await expect(page.locator('[data-goal-why="loading"]')).toHaveCount(0, { timeout: 30_000 });
      await expect(page.locator('[data-goal-why]')).toBeVisible();
      await shot('why');
      expect(await page.evaluate(faults, ['[data-goal-why]', floor] as [string, number])).toEqual([]);
      await expectNoCrash(page);
    });
  }
}
