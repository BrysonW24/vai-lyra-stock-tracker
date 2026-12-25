import { asReturningVisitor, expect, test } from './support';

const LESSONS = ['managing-emotions/fear', 'managing-emotions/greed', 'managing-emotions/revenge-trades', 'managing-emotions/sitting-on-your-hands', 'managing-emotions/size-so-you-can-sleep', 'reading-patterns/trend', 'reading-patterns/support-and-resistance', 'reading-patterns/the-setup-lyra-scores', 'reading-patterns/volume', 'reading-patterns/what-rsi-is-saying', 'reading-patterns/what-macd-is-saying', 'reading-patterns/which-chart-to-read', 'the-calendar/earnings-day', 'the-calendar/rate-decisions', 'the-calendar/ex-dividend-dates', 'the-calendar/before-and-after', 'putting-it-together/from-a-score-to-a-plan', 'putting-it-together/entry', 'putting-it-together/size', 'putting-it-together/level-and-exit', 'putting-it-together/review', 'what-you-can-own/etfs', 'what-you-can-own/bonds', 'what-you-can-own/term-deposits', 'what-you-can-own/reits', 'what-you-can-own/currencies'];

/** The words on a lesson's picture (learn-lesson-visuals-1-9-b-v3.html), on the narrowest phone: none cut, none over another. */
for (const lesson of LESSONS) {
  test(`${lesson}: every word on its picture can be read at 320`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await asReturningVisitor(page);
    await page.goto(`/education/lesson/${lesson}`);
    const row = page.getByRole('link', { name: /Try it/ });
    await expect(row).toBeVisible();
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const card = (await page.locator('section').filter({ has: row }).boundingBox())!;
    // A box holds a line's room above and under its letters too, so 2px of each is left out: two lines set close are not one over the other.
    const labels = await Promise.all((await page.locator('[data-marked-label], [data-sketch] text').all()).map(async (label) => ({ says: await label.textContent(), box: await label.boundingBox().then((full) => ({ ...full!, y: full!.y + 2, height: full!.height - 4 })) })));
    for (const [place, { says, box }] of labels.entries()) {
      expect(box.x, `${says} starts inside the card`).toBeGreaterThanOrEqual(card.x);
      expect(box.x + box.width, `${says} ends inside the card`).toBeLessThanOrEqual(card.x + card.width);
      expect(box.y, `${says} is under the card's top`).toBeGreaterThanOrEqual(card.y);
      for (const other of labels.slice(place + 1)) {
        const apart = box.x + box.width <= other.box.x || other.box.x + other.box.width <= box.x || box.y + box.height <= other.box.y || other.box.y + other.box.height <= box.y;
        expect(apart, `${says} is clear of ${other.says}`).toBe(true);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'nothing runs off the side').toBeLessThanOrEqual(320);
  });
}
