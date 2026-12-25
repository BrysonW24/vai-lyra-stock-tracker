/**
 * A theme's ten parts and its longer lists, in Chrome's engine and in Safari's, at the three phone widths they
 * are drawn for. Each opens, stays inside the screen, and keeps its words and taps at a size that can be used.
 */
import { CONTROL_FLOOR_PX, measureMobile, TAP_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { getThemeFacts, PARTS, themesWithFacts } from '../../src/lib/theme-facts';
import { asReturningVisitor, expect, expectNoCrash, test } from './support';

const pagesOf = (slug: string) => ['', ...PARTS.map(({ id }) => `/${id}`), ...PARTS.filter(({ id }) => getThemeFacts(slug)!.parts[id].all).map(({ id }) => `/${id}/all`)];

for (const [slug, width] of themesWithFacts().flatMap((slug) => [320, 375, 430].map((width) => [slug, width] as const))) {
  test(`${slug}: its parts fit a phone ${width} wide`, async ({ page, problems }) => {
    await page.setViewportSize({ width, height: 812 });
    await asReturningVisitor(page);
    for (const part of pagesOf(slug)) {
      const route = `/themes/${slug}${part}`;
      const response = await page.goto(route);
      expect(response?.status(), route).toBeLessThan(400);
      await expectNoCrash(page);
      const found = await page.evaluate(measureMobile, { textFloor: 11, tapFloor: TAP_FLOOR_PX, controlFloor: CONTROL_FLOOR_PX, bodyFloor: 14 });
      expect.soft(found.overflow, `${route} scrolls sideways: ${found.wide.join(' | ')}`).toBeLessThanOrEqual(0);
      expect.soft(found.small, `${route}: text under 11px`).toEqual([]);
      expect.soft(found.short, `${route}: controls drawn under 28px`).toEqual([]);
    }
    expect(problems.filter((problem) => /#418|#423|#425|hydrat|did not match|uncaught/i.test(problem))).toEqual([]);
  });
}

test('the kinds of money open one at a time, and Next goes on to the last part', async ({ page }) => {
  await asReturningVisitor(page);
  await page.goto('/themes/cybersecurity/money-going-in');
  await expect(page.getByText('Agreed, not finished')).toBeVisible();
  await page.getByRole('radio', { name: 'Governments' }).click();
  await expect(page.getByText('A$89.3M')).toBeVisible();
  await expect(page.getByText('Agreed, not finished')).toBeHidden();
  await page.getByRole('link', { name: 'Next: What could go wrong' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'What could go wrong' })).toBeVisible();
});
