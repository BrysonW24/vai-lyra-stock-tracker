import { asReturningVisitor, expect, test } from './support';

/**
 * The two taps in a real browser, on their page in the visual library. This build has no accounts, so the answers are
 * the ones the server gives someone signed in (its own tests hold it to them), for a made-up company with long figures.
 * The loop through the real server, to the trade on Track Record, is tests/signed-in/pretend-trade.shots.ts.
 */
const size = (amount: number | null, shares: number) => ({
  amount, shares, cost: shares * 131, costOwn: shares * 85.15, currencyCost: shares * 0.26, cashLeft: 10_000 - shares * 131, mostShares: false, token: shares ? `sample-${shares}` : null,
});
const offer = {
  ok: true, id: 'intent_NWR_1', symbol: 'NWR', company: 'Northwind Robotics International Holdings', price: 84.1, currency: 'USD', move: { text: '+1.8% today', tone: 'up' },
  reasons: [{ short: 'Volume 2.1x usual', long: 'Volume 2.1x usual on Wed 23 Dec' }],
  risk: { fact: 'Its biggest fall in the past year was 23%.', from: 'US$96.40 on 14 July to US$74.20 on 9 Oct (Yahoo).' },
  account: 'AUD', cash: 10_000, rate: { rate: 1.5385, day: '2026-12-23' }, oneCosts: 131, smallest: 500,
};
const checks = { index: 'QQQ', days: [{ days: 5, on: '2027-01-04' }, { days: 20, on: '2027-01-26' }, { days: 60, on: '2027-03-24' }] };

for (const [width, height, theme] of [[320, 568, 'light'], [375, 740, 'dark'], [1280, 800, 'light'], [1280, 800, 'dark']] as const) {
  for (const from of ['a stock', 'a plan']) {
    test(`two taps from ${from} at ${width} in ${theme}`, async ({ page, problems }) => {
      await page.setViewportSize({ width, height });
      if (theme === 'dark') await page.addInitScript(() => localStorage.setItem('lyra-theme', 'dark'));
      await asReturningVisitor(page);
      const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
      await page.route('**/api/trading/paper-try', async (route) => {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        sent.push({ url: route.request().url(), body });
        if (body.action === 'offer') return route.fulfill({ json: { ...offer, sizes: body.shares ? [size(null, Number(body.shares))] : [size(500, 3), size(1000, 7), size(2000, 15)] } });
        await new Promise((done) => setTimeout(done, 400));
        return route.fulfill({ json: { ok: true, order: { symbol: body.symbol, quantity: body.quantity }, checks } });
      });

      await page.goto('/visual-library/pretend-trade');
      await page.getByRole('region', { name: `From ${from}` }).getByRole('button', { name: 'Try it with pretend money' }).click();
      const sheet = page.getByRole('dialog', { name: 'Try it with pretend money' });
      const buy = sheet.getByRole('button', { name: 'Buy 7 with pretend money' });
      await expect(buy).toBeEnabled();
      await expect(sheet.getByText('What could go wrong')).toBeVisible();
      await expect(sheet.getByText('No real money and no real order.')).toBeAttached();

      const fits = () => sheet.evaluate((panel) => {
        const edge = panel.getBoundingClientRect();
        const outside = [...panel.querySelectorAll('*')].filter((part) => {
          const box = part.getBoundingClientRect();
          return box.width > 0 && !part.closest('.sr-only') && (box.left < edge.left - 0.5 || box.right > edge.right + 0.5);
        });
        return { outside: outside.map((part) => part.textContent), onScreen: edge.left >= 0 && edge.right <= window.innerWidth && edge.bottom <= window.innerHeight + 0.5 };
      });
      expect(await fits()).toEqual({ outside: [], onScreen: true });

      // Pressed twice, it buys once.
      await buy.dblclick();
      await expect(sheet.getByText('7 NWR bought with pretend money')).toBeVisible();
      expect(await fits()).toEqual({ outside: [], onScreen: true });
      expect(sent.map(({ body }) => body.action)).toEqual(['offer', 'buy']);
      // No name in an address.
      expect(sent.every(({ url }) => new URL(url).search === '')).toBe(true);
      await sheet.getByRole('link', { name: 'See it in Track Record' }).click();
      await expect(page).toHaveURL(/\/track-record#pretend-trades$/);
      expect(problems.filter((problem) => problem.startsWith('uncaught'))).toEqual([]);
    });
  }
}

test('a save that failed is seen on a short phone, and says nothing was bought', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await asReturningVisitor(page);
  await page.route('**/api/trading/paper-try', (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    return route.fulfill({ json: body.action === 'offer' ? { ...offer, sizes: [size(500, 3), size(1000, 7), size(2000, 15)] } : { ok: false, saved: 'not_saved', reason: 'Nothing was bought because Lyra could not save it, so try again.' } });
  });
  await page.goto('/visual-library/pretend-trade');
  await page.getByRole('region', { name: 'From a stock' }).getByRole('button', { name: 'Try it with pretend money' }).click();
  const sheet = page.getByRole('dialog', { name: 'Try it with pretend money' });
  await sheet.getByRole('button', { name: 'Buy 7 with pretend money' }).click();
  await expect(sheet.getByText('Nothing was bought because Lyra could not save it, so try again.')).toBeInViewport();
  await expect(sheet.getByRole('button', { name: 'Buy 7 with pretend money' })).toBeEnabled();
});
