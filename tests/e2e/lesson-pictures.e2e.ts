import { asReturningVisitor, expect, test } from './support';

const LESSONS = ['managing-emotions/fear', 'managing-emotions/greed', 'managing-emotions/revenge-trades', 'managing-emotions/sitting-on-your-hands', 'managing-emotions/size-so-you-can-sleep', 'reading-a-chart/trend', 'reading-a-chart/moving-averages', 'reading-a-chart/support-and-resistance', 'reading-a-chart/momentum', 'reading-a-chart/bollinger-bands', 'reading-a-chart/which-chart-to-read', 'indicators-and-their-limits/volume', 'indicators-and-their-limits/overbought-and-oversold', 'indicators-and-their-limits/what-rsi-is-saying', 'indicators-and-their-limits/macd-in-one-picture', 'indicators-and-their-limits/what-macd-is-saying', 'indicators-and-their-limits/the-setup-lyra-scores', 'indicators-and-their-limits/what-an-indicator-cannot-tell-you', 'the-calendar/earnings-day', 'the-calendar/rate-decisions', 'the-calendar/ex-dividend-dates', 'the-calendar/before-and-after', 'putting-it-together/from-a-score-to-a-plan', 'putting-it-together/entry', 'putting-it-together/size', 'putting-it-together/level-and-exit', 'putting-it-together/review', 'what-you-can-own/etfs', 'what-you-can-own/bonds', 'what-you-can-own/term-deposits', 'what-you-can-own/reits', 'what-you-can-own/currencies',
  // How markets behave, 1 to 5. Lesson 4 has no screen to try, so its row is not a link: it is held below.
  'how-markets-behave/corrections-are-normal', 'how-markets-behave/bear-markets-end', 'how-markets-behave/nobody-can-call-it', 'how-markets-behave/fees-compound-against-you',
  // How markets behave, 6 to 10.
  'how-markets-behave/active-or-index', 'how-markets-behave/who-gives-you-advice', 'how-markets-behave/four-rules-that-last', 'how-markets-behave/the-plan-for-a-fall', 'how-markets-behave/your-brain-is-the-risk'];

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
      // A drawn word's box holds a line's room above and under its letters too, so 2px of each is left out: two lines set close are not one over the other.
      const drawn = (await boxes('[data-sketch] text')).map(({ says, box }) => ({ says, box: { ...box, y: box.y + 2, height: box.height - 4 } }));
      const labels = [...(await boxes('[data-marked-label]')), ...(await boxes('[data-band-chart] [data-shaded-word]')), ...drawn];
      const around = [...(await boxes('[data-marked-chart] [data-foot-day]')), ...(await boxes('[data-marked-chart] [data-shape]')), ...(await boxes('[data-band-chart] [data-foot-day], [data-band-chart] [data-scale]'))];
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

/** The cost of sitting out (learn-lessons-markets-1-5-c-v3.html): Lyra has no screen for it, so its Try it row says so and opens nothing. */
test('how-markets-behave/the-cost-of-sitting-out: every word on its picture is inside the card, and the Try it row is not a link', async ({ page }) => {
  await asReturningVisitor(page);
  for (const width of [320, 375]) {
    await page.setViewportSize({ width, height: 740 });
    await page.goto('/education/lesson/how-markets-behave/the-cost-of-sitting-out');
    const row = page.getByText('Lyra has no screen that shows this');
    await expect(row).toBeVisible();
    await expect(page.getByRole('link', { name: /Try it/ })).toHaveCount(0);
    const card = (await page.locator('section').filter({ has: row }).boundingBox())!;
    const words = await page.locator('[data-sketch] text').all();
    expect(words.length).toBeGreaterThan(0);
    for (const word of words) {
      const box = (await word.boundingBox())!;
      expect(box.x, `${await word.textContent()} starts inside the card at ${width}`).toBeGreaterThanOrEqual(card.x);
      expect(box.x + box.width, `${await word.textContent()} ends inside the card at ${width}`).toBeLessThanOrEqual(card.x + card.width);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'nothing runs off the side').toBeLessThanOrEqual(width);
    await page.screenshot({ path: `import-shots/lesson-the-cost-of-sitting-out-${width}.png`, fullPage: true });
  }
});
