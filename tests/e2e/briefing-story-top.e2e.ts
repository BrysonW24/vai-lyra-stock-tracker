import { STORY_TOP_ROOM } from '../../src/components/briefing/story-top-room';
import { asReturningVisitor, expect, test } from './support';

/** A headline's link goes to its story and leaves STORY_TOP_ROOM above it, so the top bar must be shorter than that. */
test('the top bar on the shortest phone is shorter than the room left above a story', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 553 });
  await asReturningVisitor(page);
  await page.goto('/briefing');
  const bar = page.locator('header.sticky').first();
  await expect(bar).toBeVisible();
  const bottom = await bar.evaluate((el) => el.getBoundingClientRect().bottom);
  expect(bottom).toBeGreaterThan(40);
  expect(bottom).toBeLessThan(Number(STORY_TOP_ROOM.match(/(\d+)px/)![1]));
});
