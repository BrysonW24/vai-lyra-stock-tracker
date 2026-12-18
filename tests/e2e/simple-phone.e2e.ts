import { CONTROL_FLOOR_PX, measureMobile, TAP_FLOOR_PX } from '../../lyra-ux/mobile-measure.mjs';
import { asReturningVisitor, expect, test } from './support';

// E3: check the main content of the Simple routes in their settled, returning-visitor state.
test.use({ viewport: { width: 375, height: 812 }, hasTouch: true });

const routes = [
  ['/', 'Home'],
  ['/portfolio', 'Portfolio'],
  ['/watchlist', 'Watchlist'],
  ['/settings', 'Scan list and strategy rules'],
  ['/settings/rules', 'Strategy rules'],
  ['/radar', "Today's scan"],
  ['/tickers/NVDA', 'NVDA'],
] as const;

for (const [route, heading] of routes) {
  test(`Simple has readable text and 44px touch targets: ${route}`, async ({ page }) => {
    await asReturningVisitor(page);
    await page.context().addCookies([{ name: 'lyra_view', value: 'simple', domain: 'localhost', path: '/' }]);
    await page.addInitScript(() => localStorage.setItem('lyra.tourSeen', 'true'));
    await page.goto(route);

    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 1, name: heading, exact: true })).toBeVisible();
    await expect(main.locator('[aria-busy=true]')).toHaveCount(0);
    if (route === '/radar') await expect(main.getByText('Loading signal radar...')).toHaveCount(0);
    if (route === '/portfolio') {
      await main.getByRole('button', { name: 'Add holding' }).click();
      await expect(main.getByRole('checkbox', { name: "I don't know my cost" })).toBeVisible();
    }
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches && innerWidth === 375)).toBe(true);

    const found = await page.evaluate(measureMobile, {
      textFloor: 11,
      tapFloor: TAP_FLOOR_PX,
      controlFloor: CONTROL_FLOOR_PX,
      bodyFloor: 14,
      selector: 'main',
      includeInlineLinks: true,
    });
    expect(found.targetCount, 'settled main content contains actions').toBeGreaterThan(0);
    expect.soft(found.smallCount, `text under 11px: ${found.small.join(' | ')}`).toBe(0);
    expect.soft(found.tapCount, `touch targets under 44×44px: ${found.tap.join(' | ')}`).toBe(0);

    if (route === '/portfolio') {
      const checkbox = page.getByRole('checkbox', { name: "I don't know my cost" });
      const label = main.locator('label').filter({ has: checkbox });
      await label.scrollIntoViewIfNeeded();
      const labelBox = (await label.boundingBox())!;
      const checkboxBox = (await checkbox.boundingBox())!;
      const x = labelBox.x + labelBox.width / 2;
      expect(x).toBeGreaterThan(checkboxBox.x + checkboxBox.width);
      await page.touchscreen.tap(x, labelBox.y + labelBox.height / 2);
      await expect(checkbox).toBeChecked();
    }
  });
}

// /today moved to Home (founder, 18 Dec): the old address still works and lands there.
test('/today redirects to Home', async ({ page }) => {
  await asReturningVisitor(page);
  await page.addInitScript(() => localStorage.setItem('lyra.tourSeen', 'true'));
  await page.goto('/today');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('main').getByRole('heading', { level: 1, name: 'Home', exact: true })).toBeVisible();
});
