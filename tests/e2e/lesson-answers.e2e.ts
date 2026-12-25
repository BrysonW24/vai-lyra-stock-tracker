import { asReturningVisitor, expect, test } from './support';

/** A lesson question's answers as boxes (learn-lesson-v3.html), on the narrowest phone with an answer that takes two lines. */
test('a two-line answer, its why and its Yes stay inside their box at 320', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await asReturningVisitor(page);
  await page.goto('/education/lesson/lyra-itself/rsi-in-plain-words');
  const next = page.getByRole('button', { name: 'Next', exact: true });
  const second = page.getByRole('img', { name: 'Card 2 of 4' });
  // A press before the app has started does nothing, so press until the card moves on.
  await expect(async () => {
    if (!(await second.isVisible())) await next.click();
    await expect(second).toBeVisible({ timeout: 1_000 });
  }).toPass();
  await next.click();

  const words = page.getByText('It was sold hard and is recovering', { exact: true });
  await words.click();
  const why = page.getByText('Low and rising: the selling has eased.', { exact: true });
  await expect(why).toBeVisible();
  await expect(page.getByRole('radio', { name: 'It was sold hard and is recovering' })).toBeChecked();
  const box = page.locator('label').filter({ has: words });
  const yes = box.getByText('Yes', { exact: true });
  await expect(yes).toBeVisible();

  const lines = await words.evaluate((node) => node.getBoundingClientRect().height / parseFloat(getComputedStyle(node).lineHeight));
  expect(lines, 'the answer takes two lines').toBeGreaterThan(1.5);
  const outer = (await box.boundingBox())!;
  for (const part of [words, why, yes]) {
    const inner = (await part.boundingBox())!;
    expect(inner.x).toBeGreaterThanOrEqual(outer.x);
    expect(inner.x + inner.width).toBeLessThanOrEqual(outer.x + outer.width);
    expect(inner.y).toBeGreaterThanOrEqual(outer.y);
    expect(inner.y + inner.height).toBeLessThanOrEqual(outer.y + outer.height);
  }
  const boxes = await Promise.all((await page.getByRole('group').locator('label').all()).map(async (each) => (await each.boundingBox())!));
  expect(boxes.length).toBeGreaterThan(1);
  for (const [place, each] of boxes.entries()) {
    expect(each.height).toBeGreaterThanOrEqual(59.5);
    if (place > 0) expect(each.y - (boxes[place - 1]!.y + boxes[place - 1]!.height), 'room between the boxes').toBeCloseTo(8, 0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth), 'nothing runs off the side').toBeLessThanOrEqual(320);
});
