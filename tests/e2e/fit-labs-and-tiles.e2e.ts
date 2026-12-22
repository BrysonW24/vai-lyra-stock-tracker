import { expectLabelsAndTargetsFit } from './label-fit';
import { asReturningVisitor, expect, test } from './support';

/**
 * Row 565 (V5B-089, V5B-091 and the measured walk of v0.184.0). Tile labels were cut at 375px on
 * /strategy-lab, /simulation and /commodities; chips and buttons were 28 to 31px high on /economy
 * and /comparison; and the Log a trade form dropped to 29 to 31px at 768px, where the page still
 * has the touch tab bar. Measured here, not read from class names.
 */
for (const width of [320, 375]) {
  for (const route of ['/strategy-lab', '/simulation', '/commodities', '/economy', '/comparison']) {
    test(`labels and targets fit at ${width}px: ${route}`, async ({ page }) => {
      await expectLabelsAndTargetsFit(page, route, width);
    });
  }
}

test('the Log a trade form keeps 44px boxes at 768px, where the touch tab bar still shows', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await asReturningVisitor(page);
  await page.goto('/trades');
  await page.getByRole('button', { name: 'Log a trade' }).click();
  const form = page.getByRole('form', { name: 'Log a trade' });
  await expect(form).toBeVisible();
  // The premise: at this width the touch tab bar is still on screen.
  await expect(page.getByRole('navigation', { name: 'Primary' }).locator('visible=true')).toBeVisible();
  const heights = await form.locator('input, select, button').evaluateAll((controls) =>
    controls
      .filter((el) => el.getClientRects().length > 0 && (el as HTMLInputElement).type !== 'hidden')
      .map((el) => `${Math.round(el.getBoundingClientRect().height)}px ${el.tagName.toLowerCase()} "${(el.getAttribute('placeholder') || el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30)}"`),
  );
  expect(heights.length).toBeGreaterThanOrEqual(4);
  expect(heights.filter((line) => parseInt(line, 10) < 44)).toEqual([]);
});

// Row 497 (#437): at tablet widths the 1,100px matches table made the whole /strategy-lab page slide
// sideways (1,121px of page in a 760px window at 768). Measured: the page is no wider than the window.
// The matches table sits inside a rule set, so the test opens the first one as a reader would (under
// 1024px the list comes first; at 1280 it opens beside the list). 1280 added 2026-12-17: the fit there
// had never been measured. The table's own box width is logged and annotated, not asserted.
// The rows are read from today's market, so on some days the first rule set matches nothing and draws no
// table (22 Dec 2026). The test opens one that has matches; with none anywhere the page itself is measured.
for (const width of [768, 820, 1280]) {
  test(`/strategy-lab is no wider than the window at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 1024 });
    await asReturningVisitor(page);
    await page.goto('/strategy-lab');
    await expect(page.locator('main')).toBeVisible();
    const ruleSets = page.getByRole('list', { name: 'Rule sets' }).getByRole('button');
    await expect(ruleSets.first()).toBeVisible();
    const matching = ruleSets.filter({ has: page.getByText(/^[1-9]\d* now$/) });
    const anyMatch = (await matching.count()) > 0;
    await (anyMatch ? matching : ruleSets).first().click();
    const table = page.locator('main table').first();
    if (anyMatch) await expect(table).toBeVisible();
    else await expect(page.getByRole('region', { name: 'Matches now' })).toBeVisible();
    const { scroll, client } = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(scroll, `page is ${scroll}px wide in a ${client}px window`).toBeLessThanOrEqual(client);
    if (!anyMatch) return;
    const box = await table.evaluate((el) => {
      const parent = el.parentElement as HTMLElement;
      return { table: Math.round(el.getBoundingClientRect().width), boxScroll: parent.scrollWidth, boxClient: parent.clientWidth };
    });
    const note = `at ${width}px: table ${box.table}px, its box ${box.boxScroll}px of content in ${box.boxClient}px${box.boxScroll > box.boxClient ? ' (scrolls sideways)' : ''}`;
    testInfo.annotations.push({ type: 'strategy-lab table box', description: note });
    console.log(note);
  });
}
