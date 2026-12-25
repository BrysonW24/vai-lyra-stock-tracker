import { asReturningVisitor, expect, test } from './support';

const LESSONS = [
  ...['order-types', 'stops-and-stop-limits', 'short-selling', 'options-a-call', 'options-a-put', 'options-selling-a-call', 'margin-loans', 'leveraged-and-inverse-funds', 'futures', 'cfds'].map((id) => `orders-and-instruments/${id}`),
  'dividends-and-tax/dividends-and-franking',
  'dividends-and-tax/tax-on-a-sale',
];
/** The lessons Lyra has a screen for. The rest say so in a plain line that opens nothing. */
const OPENS = ['stops-and-stop-limits', 'options-selling-a-call', 'futures', 'cfds', 'dividends-and-franking', 'tax-on-a-sale'];

/** Orders and instruments, and Dividends and tax (learn-lessons-new-instruments-v3.html and -2-v3.html) on the narrowest phone: every word on the picture read, none over another, and a Try it row of a fair height. */
const PAYOFF = ['short-selling', 'options-a-call', 'options-a-put'];

for (const lesson of LESSONS) {
  test(`${lesson}: every word on its picture can be read at 320`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 740 });
    await asReturningVisitor(page);
    await page.goto(`/education/lesson/${lesson}`);
    const row = page.getByRole('listitem').filter({ hasText: 'Try it' });
    await expect(row).toBeVisible();
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole('link', { name: /Try it/ })).toHaveCount(OPENS.includes(lesson.split('/')[1]!) ? 1 : 0);
    const card = (await page.locator('section').filter({ has: row }).boundingBox())!;
    // A box holds a line's room above and under its letters too, so 2px of each is left out.
    const labels = await Promise.all((await page.locator('[data-sketch] text').all()).map(async (label) => ({ says: await label.textContent(), box: await label.boundingBox().then((full) => ({ ...full!, y: full!.y + 2, height: full!.height - 4 })) })));
    // Three lessons draw the kit's payoff chart, which places its own words and is held by its own tests.
    if (PAYOFF.some((id) => lesson.endsWith(id))) await expect(page.locator('[data-payoff-chart]')).toBeVisible();
    else expect(labels.length).toBeGreaterThan(0);
    for (const [place, { says, box }] of labels.entries()) {
      expect(box.x, `${says} starts inside the card`).toBeGreaterThanOrEqual(card.x);
      expect(box.x + box.width, `${says} ends inside the card`).toBeLessThanOrEqual(card.x + card.width);
      for (const other of labels.slice(place + 1)) {
        const apart = box.x + box.width <= other.box.x || other.box.x + other.box.width <= box.x || box.y + box.height <= other.box.y || other.box.y + other.box.height <= box.y;
        expect(apart, `${says} is clear of ${other.says}`).toBe(true);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth), 'nothing runs off the side').toBeLessThanOrEqual(320);
  });
}
