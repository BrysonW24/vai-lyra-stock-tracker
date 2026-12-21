import type { Locator } from '@playwright/test';
import { asReturningVisitor, expect, readLocal, test } from './support';

/**
 * Found on /saved at 320 (21 Dec): the actions under a saved name wrap onto two lines, and their 44px tap
 * areas overlapped by 16px. A tap low on "Open NVDA" landed on Remove, which removes the name at once.
 */
test.use({ viewport: { width: 320, height: 740 } });

/** How many lines the actions take, and every pair whose tap areas share more than half a pixel. */
const readActions = (row: Locator) =>
  row.evaluate((element) => {
    const areas = [...element.querySelectorAll('a, button')].map((action) => ({ name: action.textContent ?? '', box: action.getBoundingClientRect() }));
    const overlaps: string[] = [];
    areas.forEach((a, i) =>
      areas.slice(i + 1).forEach((b) => {
        const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        if (across > 0.5 && down > 0.5) overlaps.push(`${a.name} and ${b.name} by ${Math.round(down)}px`);
      }),
    );
    return { lines: new Set(areas.map(({ box }) => Math.round(box.top))).size, shortest: Math.min(...areas.map(({ box }) => box.height)), overlaps };
  });

test('a tap low on Open opens a saved name, and never removes it', async ({ page }) => {
  await asReturningVisitor(page);
  await page.addInitScript(() => {
    window.localStorage.setItem('lyra.tourSeen', 'true');
    // Only once: a name the test had removed must not come back when another page loads.
    if (window.localStorage.getItem('lyra.researchQueue.v1') === null) {
      window.localStorage.setItem('lyra.researchQueue.v1', JSON.stringify([{ symbol: 'NVDA', kind: 'ticker', savedAt: '2026-12-14T01:00:00.000Z' }]));
    }
  });
  await page.route('**/api/holdings/actions', (route) => route.fulfill({ json: { actions: {} } }));
  await page.goto('/saved');
  await page.getByRole('button', { name: 'NVDA details', exact: true }).click();
  const open = page.getByRole('link', { name: 'Open NVDA', exact: true });
  await expect(open).toBeVisible();
  await open.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));

  const row = open.locator('..');
  const drawn = await readActions(row);
  expect(drawn.lines, 'the actions wrap at this width').toBeGreaterThan(1);
  expect(drawn.overlaps).toEqual([]);
  expect(drawn.shortest).toBeGreaterThanOrEqual(44);

  // The same check with the lines pushed back together, as they were: it has to see the overlap.
  await row.evaluate((element) => { element.style.rowGap = '0px'; });
  expect((await readActions(row)).overlaps.join(', ')).toContain('by 16px');
  await row.evaluate((element) => { element.style.rowGap = ''; });

  const box = (await open.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height - 6);
  await expect(page).toHaveURL(/\/tickers\/NVDA\/more/);
  expect(await readLocal<{ symbol: string }[]>(page, 'lyra.researchQueue.v1')).toEqual([expect.objectContaining({ symbol: 'NVDA' })]);
});
