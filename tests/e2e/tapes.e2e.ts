import { asReturningVisitor, expect, test } from './support';
import type { Page } from '@playwright/test';

/**
 * The founder, 21 Dec: the tapes were "absolutely flying ... unreadable". News went by at 474 pixels a second,
 * because each tape had a fixed time for one loop however much was on it. Only a browser can measure the speed.
 */
type Reading = { name: string; speed: number; still: boolean; filled: boolean; hold: boolean };

/** Each tape on the page: pixels a second by its own clock, and whether the last copy still fills the row at the end of a loop. */
async function readTapes(page: Page): Promise<Reading[]> {
  const readings: Reading[] = [];
  for (const tape of await page.locator('.tape').all()) {
    await tape.scrollIntoViewIfNeeded();
    readings.push(
      await tape.evaluate((element) => {
        const run = element.querySelector<HTMLElement>('.tape-run');
        const name = (element as HTMLElement).dataset.tape ?? '';
        const hold = element.querySelector('button[aria-pressed]') !== null;
        if (!run) return { name, speed: 0, still: true, filled: true, hold };
        const motion = run.getAnimations()[0]!;
        const at = (time: number) => {
          motion.currentTime = time;
          return run.getBoundingClientRect().x;
        };
        motion.pause();
        const speed = at(1_000) - at(2_000);
        at(Number.parseFloat(run.style.animationDuration) * 1_000 - 1);
        const filled = run.getBoundingClientRect().right - 16 >= run.parentElement!.getBoundingClientRect().right;
        motion.play();
        return { name, speed, still: false, filled, hold };
      }),
    );
  }
  return readings;
}

for (const width of [375, 1280]) {
  test(`every tape reads at one speed with no gap at ${width} wide`, async ({ page, problems }) => {
    await page.setViewportSize({ width, height: 812 });
    await asReturningVisitor(page);
    await page.addInitScript(() => window.localStorage.setItem('lyra.tourSeen', 'true'));
    for (const path of ['/', '/visual-library']) {
      await page.goto(path);
      // Retried until the page has loaded its script: before that a tape's length is only an estimate.
      await expect(async () => {
        const tapes = await readTapes(page);
        expect(tapes.length).toBeGreaterThan(1);
        for (const tape of tapes) {
          expect(tape.filled, `${path} ${tape.name} leaves a gap`).toBe(true);
          expect(tape.hold, `${path} ${tape.name}: a hold button only while it moves`).toBe(!tape.still);
          if (!tape.still) {
            expect(tape.speed, `${path} ${tape.name}`).toBeGreaterThan(44);
            expect(tape.speed, `${path} ${tape.name}`).toBeLessThan(46);
          }
        }
        // Two figures fit a laptop's row, so that tape stands still there.
        if (width === 1280) expect(tapes.find((tape) => tape.name === (path === '/' ? 'Australia' : 'Two'))?.still).toBe(true);
      }).toPass({ timeout: 20_000 });
    }
    expect(problems).toEqual([]);
  });
}

test('nothing moves under reduced motion, and each headline shows once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await asReturningVisitor(page);
  await page.goto('/visual-library');
  const news = page.locator('.tape[data-tape="News"]');
  await news.scrollIntoViewIfNeeded();
  // Movement, not every animation: a headline's colour fades for a moment as the page settles, in place.
  const moved = await news.evaluate(async (element) => {
    const places = () => [...element.querySelectorAll('a')].map((link) => link.getBoundingClientRect().x);
    const before = places();
    await new Promise((resolve) => setTimeout(resolve, 600));
    return {
      running: element.getAnimations({ subtree: true }).filter((motion) => motion instanceof CSSAnimation).length,
      furthest: Math.max(...places().map((x, i) => Math.abs(x - before[i]!))),
    };
  });
  // At the tape's speed 600ms would be 27 pixels.
  expect(moved).toEqual({ running: 0, furthest: 0 });
  await expect(news.locator('a:visible')).toHaveCount(12);
  await expect(news.getByRole('button')).toBeHidden();
});
