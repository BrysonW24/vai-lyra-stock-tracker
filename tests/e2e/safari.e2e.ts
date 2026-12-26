/**
 * Safari's engine (WebKit) on the pages where its date wording broke the page on live, 25 Dec (React error 418),
 * and the looking-around note, which used to arrive late and push the page down.
 *
 * The WebKit Playwright ships for Linux can carry other date data than Apple's, so the browser is made to join a
 * date and a time with " at ", as Safari on a Mac does. A page that prints a whole date and time in one go then
 * differs from the server's HTML whichever data this build has.
 */
import { profileNameWhole } from './profile-name';
import { rowsAndSheetsFit } from './rows-and-sheets-fit';
import { asReturningVisitor, expect, expectNoCrash, test } from './support';
import { switchKeepsRoom } from './switch-room';

const NOTE = 'You are looking around.';

for (const route of ['/updates', '/tickers/NVDA', '/tickers/NVDA/more', '/tickers/NVDA/events', '/ipos/MRDC9', '/radar']) {
  test(`draws the server's page without a mismatch: ${route}`, async ({ page, problems }) => {
    await page.addInitScript(() => {
      const joined = (text: string) => text.replace(/, (?=\d{1,2}:\d{2})/, ' at ');
      const format = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, 'format')!.get!;
      Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', {
        configurable: true,
        get(this: Intl.DateTimeFormat) {
          const own = format.call(this) as (at?: Date | number) => string;
          return (at?: Date | number) => joined(own(at));
        },
      });
      const whole = Date.prototype.toLocaleString;
      Date.prototype.toLocaleString = function (this: Date, ...args: Parameters<typeof whole>) {
        return joined(whole.apply(this, args));
      };
    });
    await asReturningVisitor(page);
    const response = await page.goto(route);
    expect(response?.status()).toBeLessThan(400);
    // Let the page take over from the server's HTML before judging the console.
    await page.waitForTimeout(1500);
    await expectNoCrash(page);
    expect(problems.filter((problem) => /#418|#423|#425|hydrat|did not match|uncaught/i.test(problem))).toEqual([]);
  });
}

test('the looking-around note is in the first HTML for a visitor, and gone from it after Not now', async ({ page, baseURL }) => {
  await page.context().addCookies([{ name: 'lyra_explore', value: '1', url: baseURL! }]);
  // The HTML as it leaves the server, before any script has run.
  expect(await (await page.request.get('/radar')).text()).toContain(NOTE);
  await page.goto('/radar');
  await expect(page.getByText(NOTE)).toBeVisible();
  await page.getByRole('button', { name: 'Not now' }).click();
  await expect(page.getByText(NOTE)).toHaveCount(0);
  expect(await (await page.request.get('/radar')).text()).not.toContain(NOTE);
});

rowsAndSheetsFit();
profileNameWhole();
switchKeepsRoom();
