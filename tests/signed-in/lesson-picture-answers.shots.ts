import { TRACKS } from '../../src/lib/lessons';
import { expect, expectNoCrash, test } from '../e2e/support';
import { reader, signIn } from './session';

/**
 * Check yourself answered with pictures, on every lesson that asks that way, at the two phone widths, light and dark:
 * small pictures to tap side by side, and points to tap on one picture. Each wrong tap is taken with the picture it
 * draws, then the right one. Every option is checked for 44px. Pictures land in signed-in-pictures/lesson-picture-answers.
 */
const CHECKS = TRACKS.flatMap((track) =>
  track.lessons.flatMap((lesson) => {
    const at = lesson.cards.findIndex((card) => card.kind === 'question');
    const card = lesson.cards[at];
    if (card?.kind !== 'question' || !(card.on || card.answers.every((answer) => answer.picture))) return [];
    return [{ name: lesson.id, path: `/education/lesson/${track.id}/${lesson.id}`, at, answers: card.answers, right: card.right }];
  }),
);

for (const { name, path, at, answers, right } of CHECKS) {
  for (const width of [320, 375]) {
    for (const theme of ['light', 'dark']) {
      test(`lesson picture answers: ${name} at ${width} in ${theme}`, async ({ page }, { project }) => {
        const shot = async (state: string) => {
          await expectNoCrash(page);
          expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${state} scrolls sideways`).toBeLessThanOrEqual(0);
          await page.screenshot({ path: `signed-in-pictures/lesson-picture-answers/${name}-${state}-${project.name}-${width}-${theme}.png`, fullPage: true });
        };
        await page.setViewportSize({ width, height: 812 });
        await page.addInitScript((chosen) => {
          window.localStorage.setItem('lyra-theme', chosen);
          window.localStorage.setItem('lyra.tourSeen', 'true');
        }, theme);
        await signIn(page, reader('charts-reader@example.test'));

        await page.goto(path);
        const options = page.locator('[data-picture-answers]').getByRole('button');
        const next = page.getByRole('button', { name: 'Next', exact: true });
        // Drawn before it works, so the first Next is pressed until the lesson answers it.
        for (let card = 1; card <= at; card += 1) {
          await expect(async () => {
            if (await options.count()) return;
            await next.click({ timeout: 2_000 });
            if (card === at) await expect(options.first()).toBeVisible({ timeout: 1_000 });
          }).toPass();
        }
        await expect(options).toHaveCount(answers.length);
        for (const option of await options.all()) {
          const box = (await option.boundingBox())!;
          expect(Math.min(box.width, box.height), 'an option under 44px').toBeGreaterThanOrEqual(44);
          expect(box.x, 'an option off the left edge').toBeGreaterThanOrEqual(0);
          expect(box.x + box.width, 'an option off the right edge').toBeLessThanOrEqual(width);
        }

        const reply = page.locator('[data-answer-reply]');
        for (const { value, label } of answers.filter((answer) => answer.value !== right)) {
          await page.getByRole('button', { name: label }).click();
          await expect(reply.getByText('Not this one')).toBeVisible();
          await shot(`wrong-${value}`);
        }
        await page.getByRole('button', { name: answers.find((answer) => answer.value === right)!.label }).click();
        await expect(reply.getByText('Right', { exact: true })).toBeVisible();
        await shot('right');
      });
    }
  }
}
