import type { Locator } from '@playwright/test';
import { asReturningVisitor, expect, test } from './support';

/**
 * The two taps in a real browser, on their page in the visual library. This build has no accounts, so the answers are
 * the ones the server gives someone signed in (its own tests hold it to them), for a made-up company with long figures.
 * The loop through the real server, to the trade on Track Record, is tests/signed-in/pretend-trade.shots.ts.
 * It runs in Safari's engine too, since the pinned part of the sheet is where the two differ.
 */
const size = (amount: number | null, shares: number) => ({
  amount, shares, cost: shares * 193, costOwn: shares * 85.15, currencyCost: shares * 0.26, cashLeft: 10_000 - shares * 193, accountShare: shares ? shares * 1.29 : null, mostShares: false, token: shares ? `sample-${shares}` : null,
});
const offer = {
  ok: true, id: 'intent_NWR_1', symbol: 'NWR', company: 'Northwind Robotics International Holdings', price: 84.1, priceFrom: 'Yahoo Finance', priceDay: '2026-12-23', currency: 'USD', move: { text: '+1.8% today', tone: 'up' },
  reasons: [{ short: 'Volume 2.1x usual', long: 'Volume 2.1x usual on Wed 23 Dec' }],
  risk: { fact: 'Its biggest fall in the past year was 23%, July to October.', from: 'US$96.40 on 14 July to US$74.20 on 9 Oct (Yahoo).' },
  account: 'AUD', cash: 10_000, rate: { rate: 1.5385, day: '2026-12-23' }, oneCosts: 193, smallest: 500,
};
/** The total and Buy, whole and on the screen, with nothing over them, and every figure on one line. */
const inReach = (sheet: Locator) => sheet.evaluate((panel) => {
  const seen = (part: Element | null) => {
    if (!part) return false;
    const box = part.getBoundingClientRect();
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return box.height > 0 && box.top >= 0 && box.bottom <= window.innerHeight && Boolean(top && (part.contains(top) || top.contains(part)));
  };
  const buy = [...panel.querySelectorAll('button')].find((button) => /^Buy /.test(button.textContent ?? '')) ?? null;
  const split = [...panel.querySelectorAll('b')].filter((figure) => /\d/.test(figure.textContent ?? '')).filter((figure) => {
    const words = document.createRange();
    words.selectNodeContents(figure);
    return new Set([...words.getClientRects()].map((line) => Math.round(line.top))).size > 1;
  });
  return { total: seen(panel.querySelector('[data-total]')), buy: seen(buy), split: split.map((figure) => figure.textContent), scrolled: panel.scrollTop };
});
/** How far a part of the sheet reaches behind the pinned one. 0 when it is clear of it. */
const hidden = (part: Locator) => part.evaluate((box) => Math.max(0, box.getBoundingClientRect().bottom - box.closest('[role="dialog"]')!.querySelector('[data-pinned]')!.getBoundingClientRect().top));
const checks = { index: 'QQQ', days: [{ days: 5, on: '2027-01-04' }, { days: 20, on: '2027-01-26' }, { days: 60, on: '2027-03-24' }] };

for (const [width, height, theme] of [[320, 568, 'light'], [375, 740, 'dark'], [430, 932, 'light'], [1280, 800, 'light'], [1280, 800, 'dark']] as const) {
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
      expect(await inReach(sheet)).toEqual({ total: true, buy: true, split: [], scrolled: 0 });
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
      // Each day Lyra looks again is on one line.
      const days = await sheet.getByText(/^(Mon|Tue|Wed|Thu|Fri) \d+ \w+$/).evaluateAll((all) => all.map((day) => Math.round(day.getBoundingClientRect().height)));
      expect(days).toHaveLength(3);
      expect(Math.max(...days)).toBeLessThan(30);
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
  const said = sheet.getByText('Nothing was bought because Lyra could not save it, so try again.');
  await expect(said).toBeInViewport({ ratio: 1 });
  await expect.poll(() => hidden(said)).toBe(0);
  const buy = sheet.getByRole('button', { name: 'Buy 7 with pretend money' });
  await expect(buy).toBeEnabled();
  // It fails again, from where it was left and then from the top of the sheet: seen each time.
  for (const top of [false, true]) {
    if (top) await sheet.evaluate((panel) => { panel.scrollTop = 0; });
    const answered = page.waitForResponse('**/api/trading/paper-try');
    await buy.click();
    await answered;
    await expect(buy).toBeEnabled();
    await expect(said).toBeInViewport({ ratio: 1 });
    await expect.poll(() => hidden(said)).toBe(0);
  }
});

test('a box being typed in, and what is wrong with it, are never behind Buy on a short phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await asReturningVisitor(page);
  await page.route('**/api/trading/paper-try', (route) => route.fulfill({ json: { ...offer, sizes: [size(500, 3), size(1000, 7), size(2000, 15)] } }));
  await page.goto('/visual-library/pretend-trade');
  await page.getByRole('region', { name: 'From a stock' }).getByRole('button', { name: 'Try it with pretend money' }).click();
  const sheet = page.getByRole('dialog', { name: 'Try it with pretend money' });
  const target = sheet.getByRole('textbox', { name: 'Target (US$)' });
  await target.focus();
  // A person types some time after they tap: the sheet has settled round the box before the words under it appear.
  await page.evaluate(() => new Promise((settled) => requestAnimationFrame(() => requestAnimationFrame(settled))));
  const wrong = sheet.getByText('Needs to be above the price.');
  await target.fill('1');
  // Said once the person stops typing, which makes the field taller.
  await expect(wrong).toBeVisible();
  for (const part of [target, wrong]) {
    await expect.poll(() => hidden(part)).toBe(0);
    await expect(part).toBeInViewport({ ratio: 1 });
  }
  expect(await inReach(sheet)).toMatchObject({ total: true, buy: true });
  // Scrolled to its end, the pinned part still reaches the bottom of the sheet.
  const gap = await sheet.evaluate((panel) => {
    panel.scrollTop = panel.scrollHeight;
    return panel.getBoundingClientRect().bottom - panel.querySelector('[data-pinned]')!.getBoundingClientRect().bottom;
  });
  expect(gap).toBeLessThanOrEqual(2);
  await expect(sheet.getByRole('button', { name: 'Buy 7 with pretend money' })).toBeDisabled();
});

test('pressing Buy while it is off says what is wrong with a half-typed target, clear of Buy', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await asReturningVisitor(page);
  await page.route('**/api/trading/paper-try', (route) => route.fulfill({ json: { ...offer, sizes: [size(500, 3), size(1000, 7), size(2000, 15)] } }));
  await page.goto('/visual-library/pretend-trade');
  await page.getByRole('region', { name: 'From a stock' }).getByRole('button', { name: 'Try it with pretend money' }).click();
  const sheet = page.getByRole('dialog', { name: 'Try it with pretend money' });
  const target = sheet.getByRole('textbox', { name: 'Target (US$)' });
  await target.focus();
  await page.evaluate(() => new Promise((settled) => requestAnimationFrame(() => requestAnimationFrame(settled))));
  await target.fill('1');
  // The button is off, so the press goes to the place on the screen, as a finger does.
  const at = (await sheet.getByRole('button', { name: 'Buy 7 with pretend money' }).boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  const wrong = sheet.getByText('Needs to be above the price.');
  await expect(wrong).toBeVisible();
  for (const part of [target, wrong]) {
    await expect.poll(() => hidden(part)).toBe(0);
    await expect(part).toBeInViewport({ ratio: 1 });
  }
});

test('a buy with no clear answer leads to the practice account, and never to a second buy', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await asReturningVisitor(page);
  await page.route('**/api/trading/paper-try', (route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    return body.action === 'offer' ? route.fulfill({ json: { ...offer, sizes: [size(500, 3), size(1000, 7), size(2000, 15)] } }) : route.fulfill({ status: 504, contentType: 'text/html', body: '<h1>Timed out</h1>' });
  });
  await page.goto('/visual-library/pretend-trade');
  await page.getByRole('region', { name: 'From a stock' }).getByRole('button', { name: 'Try it with pretend money' }).click();
  const sheet = page.getByRole('dialog', { name: 'Try it with pretend money' });
  await sheet.getByRole('button', { name: 'Buy 7 with pretend money' }).click();
  await expect(sheet.getByRole('link', { name: 'Open your practice account' })).toBeInViewport({ ratio: 1 });
  await expect(sheet.getByText('Lyra did not get an answer.')).toBeInViewport({ ratio: 1 });
  await expect(sheet.getByRole('button', { name: /^Buy/ })).toHaveCount(0);
});

/** Three months of a made-up rate, a figure for each weekday, as the server sends the bank's. */
const dollarLine = (() => {
  const days: string[] = [];
  const audPerUsd: number[] = [];
  for (let at = Date.parse('2026-09-23T00:00:00Z'); at <= Date.parse('2026-12-23T00:00:00Z'); at += 86_400_000) {
    const day = new Date(at);
    if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
    days.push(day.toISOString().slice(0, 10));
    audPerUsd.push(Math.round((1.52 + 0.03 * Math.sin(days.length / 6)) * 10_000) / 10_000);
  }
  return { ok: true, days, audPerUsd, source: 'European Central Bank', worked: 'Worked out by Lyra from euro rates' };
})();

for (const [width, height, theme] of [[320, 568, 'dark'], [375, 740, 'light'], [1280, 800, 'light']] as const) {
  test(`the dollar and this trade is one tap down, whole at ${width} in ${theme}, and buys nothing`, async ({ page, problems }) => {
    await page.setViewportSize({ width, height });
    if (theme === 'dark') await page.addInitScript(() => localStorage.setItem('lyra-theme', 'dark'));
    await asReturningVisitor(page);
    const sent: string[] = [];
    await page.route('**/api/trading/paper-try', (route) => {
      const { action } = route.request().postDataJSON() as { action: string };
      sent.push(action);
      return route.fulfill({ json: action === 'dollar' ? dollarLine : { ...offer, sizes: [size(500, 3), size(1000, 7), size(2000, 15)] } });
    });
    await page.goto('/visual-library/pretend-trade');
    await page.getByRole('region', { name: 'From a stock' }).getByRole('button', { name: 'Try it with pretend money' }).click();
    const sheet = page.getByRole('dialog', { name: 'Try it with pretend money' });
    await expect(sheet.getByRole('button', { name: 'Buy 7 with pretend money' })).toBeEnabled();
    // Under what it costs: the shares in their own currency, and the rate with its day.
    await expect(sheet.locator('[data-rate-line]').getByText('US$588.70 of shares.')).toBeVisible();
    await expect(sheet.locator('[data-rate-line]').getByText("US$1 = A$1.5385, Yahoo Finance's rate for Wed 23 Dec.")).toBeVisible();
    await expect(sheet.locator('[data-price-from]')).toHaveText('Price from Yahoo Finance, Wed 23 Dec.');
    expect(sent).toEqual(['offer']);

    await sheet.getByRole('button', { name: 'How the dollar changes this' }).click();
    const view = page.getByRole('dialog', { name: 'The dollar and this trade' });
    await expect(view.getByRole('img')).toBeVisible();
    await expect(view.getByText('European Central Bank daily rates to Wed 23 Dec.')).toBeVisible();
    await expect(view.getByText('Worked out by Lyra from euro rates.')).toBeVisible();
    // 7 at US$84.10 is US$588.70, A$905.71 at the rate, and the three rows add up to what is paid.
    await expect(view.getByText('US$588.70 at A$1.5385')).toBeVisible();
    for (const figure of ['A$905.71', 'A$445.29', 'A$1,351.00']) await expect(view.getByText(figure, { exact: true })).toBeVisible();
    await expect(view.getByText('Price from Yahoo Finance, Wed 23 Dec.')).toBeVisible();
    await expect(view.getByText("Rate used: US$1 = A$1.5385, Yahoo Finance's rate for Wed 23 Dec.")).toBeVisible();
    await expect(view.getByText('These shares are worth A$863, with no change in the share price.')).toBeVisible();
    const seen = await view.evaluate((panel) => {
      const edge = panel.getBoundingClientRect();
      const outside = [...panel.querySelectorAll('*')].filter((part) => {
        const box = part.getBoundingClientRect();
        return box.width > 0 && !part.closest('.sr-only') && (box.left < edge.left - 0.5 || box.right > edge.right + 0.5);
      });
      const split = [...panel.querySelectorAll('b')].filter((figure) => /\d/.test(figure.textContent ?? '')).filter((figure) => {
        const words = document.createRange();
        words.selectNodeContents(figure);
        return new Set([...words.getClientRects()].map((line) => Math.round(line.top))).size > 1;
      });
      const chart = panel.querySelector('[data-rate-chart] svg')!.getBoundingClientRect();
      return { outside: outside.map((part) => part.textContent), split: split.map((figure) => figure.textContent), onScreen: edge.left >= 0 && edge.right <= window.innerWidth && edge.bottom <= window.innerHeight + 0.5, drawn: chart.width > 100 && chart.height > 60 };
    });
    expect(seen).toEqual({ outside: [], split: [], onScreen: true, drawn: true });
    await expect(view.getByRole('button', { name: /^Buy/ })).toHaveCount(0);

    await view.getByRole('button', { name: 'Back to the trade' }).click();
    await expect(sheet.getByRole('button', { name: 'Buy 7 with pretend money' })).toBeEnabled();
    expect(sent).toEqual(['offer', 'dollar']);
    expect(problems.filter((problem) => problem.startsWith('uncaught'))).toEqual([]);
  });
}

for (const width of [320, 375, 430]) {
  test(`picking an amount moves nothing above it, and its share of the account is whole at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 740 });
    await asReturningVisitor(page);
    await page.route('**/api/trading/paper-try', (route) => route.fulfill({ json: { ...offer, sizes: [size(500, 3), size(1000, 7), size(2000, 15)] } }));
    await page.goto('/visual-library/pretend-trade');
    await page.getByRole('region', { name: 'From a stock' }).getByRole('button', { name: 'Try it with pretend money' }).click();
    const sheet = page.getByRole('dialog', { name: 'Try it with pretend money' });
    const line = sheet.locator('[data-account-share]');
    await expect(line).toHaveText('NWR would be 9% of your practice account.');
    await line.evaluate((part) => part.scrollIntoView({ block: 'center' }));
    const place = () => line.evaluate((part) => { const box = part.getBoundingClientRect(); return [box.top, box.height].map(Math.round); });
    const before = await place();
    for (const [amount, words] of [['A$2,000', '19%'], ['A$500', '4%']]) {
      await sheet.getByText(amount, { exact: true }).click();
      await expect(line).toHaveText(`NWR would be ${words} of your practice account.`);
      expect(await place()).toEqual(before);
      await expect.poll(() => hidden(line)).toBe(0);
    }
  });
}

/** How the row at the top of the sheet sits: what is cut or broken in it, and how many lines the move takes. */
const nameRow = (sheet: Locator) => sheet.getByRole('listitem').first().evaluate((row) => {
  const leaf = [...row.querySelectorAll('span')].filter((part) => !part.children.length && part.textContent);
  const lines = (part: Element, from: number, to: number) => {
    const range = document.createRange();
    range.setStart(part.firstChild!, from);
    range.setEnd(part.firstChild!, to);
    return new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size;
  };
  const broken = leaf.flatMap((part) => [...part.textContent!.matchAll(/[^ ]+/g)].filter((word) => lines(part, word.index, word.index + word[0].length) > 1).map((word) => word[0]));
  const move = leaf.find((part) => part.textContent!.includes('%'))!;
  const edge = row.closest('[role="dialog"]')!.getBoundingClientRect().right;
  return {
    broken, cut: leaf.filter((part) => part.scrollWidth > part.clientWidth + 1 && getComputedStyle(part).overflow === 'hidden').map((part) => part.textContent),
    outside: leaf.filter((part) => part.getBoundingClientRect().right > edge).map((part) => part.textContent), moveLines: lines(move, 0, move.textContent!.length),
  };
});

for (const width of [320, 375, 430]) {
  test(`the code, the company's words and the day of the move are each whole at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 320 ? 568 : 740 });
    await asReturningVisitor(page);
    let share: object = {};
    await page.route('**/api/trading/paper-try', (route) => route.fulfill({ json: { ...offer, ...share, sizes: [size(500, 3), size(1000, 7), size(2000, 15)] } }));
    for (const [symbol, company, text, lines] of [
      ['NWRB', 'Northwind Robotics', '+0.4% on Wednesday', width === 320 ? 2 : null],
      ['BHP.AX', 'Northwind International Telecommunications Holdings', '-12.4% on Wednesday', width === 320 ? 2 : null],
      ['BHP.AX', 'Northwind International Telecommunications Holdings', '+12.4% on Thursday', width === 320 ? 2 : null],
      ['NWRB', 'Northwind Robotics', '-1.8% today', 1],
    ] as const) {
      share = { symbol, company, move: { text, tone: text.startsWith('-') ? 'down' : 'up' } };
      await page.goto('/visual-library/pretend-trade');
      await page.getByRole('region', { name: 'From a stock' }).getByRole('button', { name: 'Try it with pretend money' }).click();
      const sheet = page.getByRole('dialog', { name: 'Try it with pretend money' });
      await expect(sheet.getByText(text)).toBeVisible();
      const seen = await nameRow(sheet);
      expect(seen, `${symbol} ${text}`).toMatchObject({ broken: [], cut: [], outside: [], ...(lines ? { moveLines: lines } : {}) });
    }
  });
}
