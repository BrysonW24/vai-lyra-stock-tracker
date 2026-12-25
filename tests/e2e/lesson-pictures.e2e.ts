import { asReturningVisitor, expect, test } from './support';

const LESSONS = ['managing-emotions/fear', 'managing-emotions/greed', 'managing-emotions/revenge-trades', 'managing-emotions/sitting-on-your-hands', 'managing-emotions/size-so-you-can-sleep', 'reading-patterns/trend', 'reading-patterns/support-and-resistance', 'reading-patterns/the-setup-lyra-scores', 'reading-patterns/volume'];

type Box = { x: number; y: number; width: number; height: number };
const clear = (a: Box, b: Box) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;

/**
 * The words on a lesson's picture (learn-lesson-visuals-1-9-c-v3.html), on the narrowest phone and the usual one: none
 * cut, none over another, and none over a mark or a date.
 */
for (const lesson of LESSONS) {
  test(`${lesson}: every word on its picture can be read at 320 and 375`, async ({ page }) => {
    await asReturningVisitor(page);
    for (const width of [320, 375]) {
      await page.setViewportSize({ width, height: 740 });
      await page.goto(`/education/lesson/${lesson}`);
      const row = page.getByRole('link', { name: /Try it/ });
      await expect(row).toBeVisible();
      expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      const card = (await page.locator('section').filter({ has: row }).boundingBox())!;
      const boxes = async (selector: string) => Promise.all((await page.locator(selector).all()).map(async (part) => ({ says: (await part.textContent()) || 'a mark', box: (await part.boundingBox())! })));
      const labels = await boxes('[data-marked-label]');
      const around = [...(await boxes('[data-marked-chart] [data-foot-day]')), ...(await boxes('[data-marked-chart] [data-shape]'))];
      for (const [place, { says, box }] of labels.entries()) {
        expect(box.x, `${says} starts inside the card at ${width}`).toBeGreaterThanOrEqual(card.x);
        expect(box.x + box.width, `${says} ends inside the card at ${width}`).toBeLessThanOrEqual(card.x + card.width);
        expect(box.y, `${says} is under the card's top at ${width}`).toBeGreaterThanOrEqual(card.y);
        for (const other of [...labels.slice(place + 1), ...around]) expect(clear(box, other.box), `${says} is clear of ${other.says} at ${width}`).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth), 'nothing runs off the side').toBeLessThanOrEqual(width);
    }
  });
}
