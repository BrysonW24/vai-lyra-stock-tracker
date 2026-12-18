import { CONTROL_FLOOR_PX, measureMobile, TAP_FLOOR_PX, TEXT_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { asReturningVisitor, expect, test } from './support';

// Changes Lyra made on a phone: the list, the Undo sheet and the empty page keep the 12px text floor
// and 44px taps. The run is Solo, so the list is this browser's own.
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

const floors = { textFloor: TEXT_FLOOR_PX, tapFloor: TAP_FLOOR_PX, controlFloor: CONTROL_FLOOR_PX, bodyFloor: 14, includeInlineLinks: true };

test('the list and its Undo sheet are readable and tappable at 375', async ({ page }) => {
  await asReturningVisitor(page);
  await page.addInitScript(() => {
    localStorage.setItem('lyra.tourSeen', 'true');
    localStorage.setItem('lyra.watchlist.items', JSON.stringify([{ symbol: 'NVDA' }]));
    localStorage.setItem('lyra.changes', JSON.stringify([{ id: 'e2e-1', kind: 'add_watchlist', symbol: 'NVDA', at: new Date().toISOString() }]));
  });
  await page.goto('/account/changes');

  const main = page.getByRole('main');
  await expect(main.getByRole('heading', { level: 1, name: 'Changes Lyra made' })).toBeVisible();
  await expect(main.getByText('Added NVDA to your watchlist')).toBeVisible();
  const list = await page.evaluate(measureMobile, { ...floors, selector: 'main' });
  expect(list.targetCount).toBeGreaterThan(0);
  expect.soft(list.smallCount, `text under 12px: ${list.small.join(' | ')}`).toBe(0);
  expect.soft(list.tapCount, `touch targets under 44px: ${list.tap.join(' | ')}`).toBe(0);

  await main.getByRole('button', { name: 'Undo: Added NVDA to your watchlist' }).tap();
  const sheet = page.getByRole('dialog', { name: 'Undo this change?' });
  await expect(sheet).toBeVisible();
  const asked = await page.evaluate(measureMobile, { ...floors, selector: '[role=dialog]' });
  expect.soft(asked.smallCount, `text under 12px: ${asked.small.join(' | ')}`).toBe(0);
  expect.soft(asked.tapCount, `touch targets under 44px: ${asked.tap.join(' | ')}`).toBe(0);

  await sheet.getByRole('button', { name: 'Undo', exact: true }).tap();
  await expect(main.getByText('NVDA is off your watchlist.')).toBeVisible();
  await expect(main.getByText('Undone')).toBeVisible();
});

test('the empty page is readable and tappable at 375', async ({ page }) => {
  await asReturningVisitor(page);
  await page.addInitScript(() => localStorage.setItem('lyra.tourSeen', 'true'));
  await page.goto('/account/changes');

  const main = page.getByRole('main');
  await expect(main.getByText('Lyra has logged no trades for you.')).toBeVisible();
  await expect(main.getByRole('button', { name: 'Ask Lyra' })).toBeVisible();
  const empty = await page.evaluate(measureMobile, { ...floors, selector: 'main' });
  expect.soft(empty.smallCount, `text under 12px: ${empty.small.join(' | ')}`).toBe(0);
  expect.soft(empty.tapCount, `touch targets under 44px: ${empty.tap.join(' | ')}`).toBe(0);
});
