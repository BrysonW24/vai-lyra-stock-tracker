// @vitest-environment jsdom
/** The two taps as a person makes them, against the answers the server gives (route.test.ts checks those). */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TryWithPretendMoney, type PlanToTry } from '@/components/practice/TryWithPretendMoney';
import { dayInWords } from '@/lib/local-day';
import type { PaperTryOffer, PaperTrySize } from '@/lib/trading/paper-try';

const size = (amount: number | null, shares: number, cost: number, over: Partial<PaperTrySize> = {}): PaperTrySize => ({
  amount, shares, cost, costOwn: Math.round((cost / 1.5385) * 100) / 100, currencyCost: 0, cashLeft: 10_000 - cost, accountShare: shares ? shares * 1.2939 : null, mostShares: false, token: shares ? `token-${shares}` : null, ...over,
});
const OFFER: PaperTryOffer = {
  ok: true, id: 'intent_NWR_1798153200000', symbol: 'NWR', company: 'Northwind Robotics', price: 84.1, priceFrom: 'Yahoo Finance', currency: 'USD',
  move: { text: '+1.8% today', tone: 'up' }, reasons: [{ short: 'Volume 2.1x usual', long: 'Volume 2.1x usual on Wed 23 Dec' }],
  risk: { fact: 'Its biggest fall in the past year was 23%, July to October.', from: 'US$96.40 on 14 July to US$74.20 on 9 Oct (Yahoo).' },
  account: 'AUD', cash: 10_000, rate: { rate: 1.5385, day: '2026-12-23' }, oneCosts: 134.13, smallest: 500,
  sizes: [size(500, 3, 393.2), size(1000, 7, 911.19, { costOwn: 592.26, cashLeft: 9088.81 }), size(2000, 15, 1947.3)],
};
const BOUGHT = { ok: true, order: { symbol: 'NWR', quantity: 7 }, checks: { index: 'QQQ', days: [{ days: 5, on: '2027-01-04' }, { days: 20, on: '2027-01-26' }, { days: 60, on: '2027-03-24' }] } };

let answers: Array<{ status?: number; body: unknown } | 'lost' | Promise<{ status?: number; body: unknown }>>;
let sent: Array<{ address: string; body: Record<string, unknown> }>;
beforeEach(() => {
  window.sessionStorage.clear();
  answers = [];
  sent = [];
  vi.stubGlobal('fetch', vi.fn(async (address: string, init: { body: string }) => {
    sent.push({ address, body: JSON.parse(init.body) });
    const next = await answers.shift();
    if (!next || next === 'lost') throw new TypeError('Failed to fetch');
    return { status: next.status ?? 200, json: async () => { if (next.body === undefined) throw new SyntaxError('Unexpected end of JSON input'); return next.body; } };
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const open = async (offer: unknown = OFFER, plan?: PlanToTry, status?: number) => {
  answers.push({ body: offer, status });
  render(<TryWithPretendMoney symbol="NWR" cameFrom={plan ? 'plan' : 'stock_page'} plan={plan} />);
  fireEvent.click(screen.getByRole('button', { name: 'Try it with pretend money' }));
  const sheet = await screen.findByRole('dialog', { name: 'Try it with pretend money' });
  await waitFor(() => expect(within(sheet).queryByText(/^Reading/)).toBeNull());
  return within(sheet);
};
const buyButton = (sheet: ReturnType<typeof within>) => sheet.queryByRole('button', { name: /^Buy \d/ });

describe('the first tap', () => {
  it('asks nothing until it is pressed, and puts no name in an address', async () => {
    render(<TryWithPretendMoney symbol="NWR" cameFrom="stock_page" />);
    expect(sent).toEqual([]);
    cleanup();
    await open();
    expect(sent).toEqual([{ address: '/api/trading/paper-try', body: { action: 'offer', symbol: 'NWR' } }]);
  });

  it('shows the price, the risk, what A$1,000 buys with its costs and rate, and that it is pretend', async () => {
    const sheet = await open();
    for (const text of ['US$84.10', '+1.8% today', 'Volume 2.1x usual', 'Its biggest fall in the past year was 23%, July to October.', 'Buys 7 shares', 'A$911', 'US$592.26', 'With costs, at 1.5385 on 23 Dec', 'A$9,089', 'Kept as a note: nothing is sold and no alert is sent.', 'No real money and no real order.']) {
      expect(sheet.getByText(text)).toBeTruthy();
    }
    expect(buyButton(sheet)?.textContent).toBe('Buy 7 with pretend money');
  });

  it('gives the cost of changing money its own line, and none when no money is changed', async () => {
    const sheet = await open({ ...OFFER, sizes: [size(1000, 7, 911.19, { currencyCost: 1.82 })] });
    expect(sheet.getByText('Currency cost').closest('li, div')!.parentElement!.textContent).toContain('A$1.82');
    cleanup();
    expect((await open()).queryByText('Currency cost')).toBeNull();
    cleanup();
    expect((await open({ ...OFFER, sizes: [size(1000, 7, 911.19, { currencyCost: null })] })).getByText('Not counted')).toBeTruthy();
  });

  it('says how much of the practice account the share would be, for every amount', async () => {
    const sheet = await open();
    for (const [amount, words] of [['A$500', '4%'], ['A$1,000', '9%'], ['A$2,000', '19%']]) {
      fireEvent.click(sheet.getByRole('radio', { name: amount }));
      expect(sheet.getByText(`NWR would be ${words} of your practice account.`)).toBeTruthy();
      expect(buyButton(sheet)).toHaveProperty('disabled', false);
    }
    cleanup();
    expect((await open({ ...OFFER, sizes: [size(null, 2, 263.64)] }, { shares: 2 })).getByText('NWR would be 3% of your practice account.')).toBeTruthy();
    cleanup();
    expect((await open({ ...OFFER, sizes: [size(1000, 7, 911.19, { accountShare: 0.4 })] })).getByText('NWR would be less than 1% of your practice account.')).toBeTruthy();
  });

  it.each([
    ["the account's value is not known", [size(1000, 7, 911.19, { accountShare: null })]],
    ['the amount buys no shares', [size(1000, 0, 0)]],
    ['there is not enough practice cash', []],
  ])('leaves that line out when %s', async (_what, sizes) => {
    expect((await open({ ...OFFER, sizes })).queryByText(/of your practice account/)).toBeNull();
  });

  it('keeps the total beside Buy, once, and says why when there is none yet', async () => {
    const sheet = await open();
    const pinned = buyButton(sheet)!.closest('[data-pinned]')!;
    expect(pinned.querySelector('[data-total]')!.textContent).toBe('Buys 7 sharesA$911');
    expect(sheet.getAllByText('A$911')).toHaveLength(1);
    cleanup();
    const planned = await open({ ...OFFER, sizes: [size(null, 2, 263.64)] }, { shares: 2 });
    fireEvent.change(planned.getByRole('textbox', { name: 'Shares, from your plan' }), { target: { value: '' } });
    expect(planned.getByText('Type how many shares to see the cost.').closest('[data-pinned]')).toBeTruthy();
    expect(planned.getByRole('button', { name: 'Buy with pretend money' })).toHaveProperty('disabled', true);
  });

  it('changes with the amount', async () => {
    const sheet = await open();
    fireEvent.click(sheet.getByRole('radio', { name: 'A$500' }));
    expect(buyButton(sheet)?.textContent).toBe('Buy 3 with pretend money');
  });

  it('starts on the amount that buys a share when the middle one does not, so a dear share is still two taps', async () => {
    const sheet = await open({ ...OFFER, oneCosts: 1406.2, sizes: [size(500, 0, 0), size(1000, 0, 0), size(2000, 1, 1406.2)] });
    expect(buyButton(sheet)?.textContent).toBe('Buy 1 with pretend money');
  });

  it('says so when one share costs more than the amount picked, and offers the amount that buys one', async () => {
    const sheet = await open({ ...OFFER, oneCosts: 1406.2, sizes: [size(500, 0, 0), size(1000, 0, 0), size(2000, 1, 1406.2)] });
    fireEvent.click(sheet.getByRole('radio', { name: 'A$1,000' }));
    expect(sheet.getByText('One share costs A$1,406.')).toBeTruthy();
    expect(sheet.getByText('That is more than A$1,000, so this buys nothing.')).toBeTruthy();
    expect(sheet.getByText('A$2,000 buys 1 share for A$1,406.')).toBeTruthy();
    expect(buyButton(sheet)).toBeNull();
    fireEvent.click(sheet.getByRole('button', { name: 'Use A$2,000 instead' }));
    expect(buyButton(sheet)?.textContent).toBe('Buy 1 with pretend money');
  });

  it.each([
    ['too little practice cash', { ...OFFER, cash: 312.4, sizes: [] }, 200, 'You have A$312.40 of practice cash left.'],
    ['a price too old to use', { ok: false, reason: "The latest price Lyra has for this is from 26 Oct, so it can't be tried yet." }, 200, "The latest price Lyra has for this is from 26 Oct, so it can't be tried yet."],
    ['no exchange rate', { ok: false, reason: 'Lyra has no exchange rate it can use right now, so try again.' }, 200, 'Lyra has no exchange rate it can use right now, so try again.'],
    ['nobody signed in', { ok: false, signIn: true, reason: 'Sign in to keep a pretend trade.' }, 401, 'Sign in to keep a pretend trade.'],
  ])('offers nothing to buy with %s, and says why', async (what, answer, status, words) => {
    const sheet = await open(answer, undefined, status);
    expect(sheet.getByText(words)).toBeTruthy();
    expect(buyButton(sheet)).toBeNull();
    expect(Boolean(sheet.queryByRole('link', { name: 'Sign in' }))).toBe(what === 'nobody signed in');
  });
});

describe('a sheet that cannot buy always has something useful to press', () => {
  it.each([
    ['too little practice cash', { ...OFFER, cash: 312.4, sizes: [] }],
    ['a share dearer than every amount', { ...OFFER, oneCosts: 9000, sizes: [size(500, 0, 0), size(1000, 0, 0), size(2000, 0, 0)] }],
    ['an order that did not pass the checks', { ...OFFER, sizes: [size(1000, 7, 911.19, { token: null, refused: { headline: 'More than your practice cash.', line: 'You have less than this costs.' } })] }],
  ])('with %s, the practice account', async (_what, answer) => {
    const sheet = await open(answer);
    expect(buyButton(sheet)).toBeNull();
    expect(sheet.getByRole('link', { name: 'Open your practice account' }).getAttribute('href')).toBe('/paper-bot');
  });

  it('offers Done, not Try again, when trying again cannot help', async () => {
    const sheet = await open({ ok: false, reason: 'NWR has no score yet, so there is nothing to check it on.', wait: true });
    expect(sheet.queryByRole('button', { name: 'Try again' })).toBeNull();
    fireEvent.click(sheet.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('keeps Try again when it can', async () => {
    const sheet = await open({ ok: false, reason: 'Lyra has no price for NWR right now.' });
    expect(sheet.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('opens where the currency is set when there is none', async () => {
    const sheet = await open({ ok: false, reason: "Your currency isn't set, so set it in Your money first.", needsCurrency: true });
    expect(sheet.getByRole('link', { name: 'Set your currency' }).getAttribute('href')).toBe('/onboarding?beat=capital&only=1');
  });
});

describe('the second tap', () => {
  it('sends the order it was given, the levels and the most it may cost, then says when Lyra looks again', async () => {
    const sheet = await open();
    fireEvent.change(sheet.getByRole('textbox', { name: 'Stop (US$)' }), { target: { value: '77.40' } });
    fireEvent.change(sheet.getByRole('textbox', { name: 'Target (US$)' }), { target: { value: '98' } });
    answers.push({ body: BOUGHT });
    fireEvent.click(buyButton(sheet)!);
    expect(await sheet.findByText('7 NWR bought with pretend money')).toBeTruthy();
    expect(sent[1].body).toMatchObject({ action: 'buy', id: OFFER.id, symbol: 'NWR', quantity: 7, token: 'token-7', idea: { cameFrom: 'stock_page', stopPrice: 77.4, targetPrice: 98 } });
    expect((sent[1].body.upTo as number) * 1.5385).toBeCloseTo(1000, 6);
    for (const text of ['Mon 4 Jan', 'Tue 26 Jan', 'Wed 24 Mar', 'Nasdaq-100 fund', 'QQQ, since this is a US share']) expect(sheet.getByText(text)).toBeTruthy();
    expect(sheet.getByRole('link', { name: 'See it in Track Record' }).getAttribute('href')).toBe('/track-record#pretend-trades');
  });

  it('buys once however fast it is pressed', async () => {
    const sheet = await open();
    let answer: (value: { body: unknown }) => void = () => {};
    answers.push(new Promise((done) => { answer = done; }));
    const button = buyButton(sheet)!;
    fireEvent.click(button);
    fireEvent.click(button);
    fireEvent.click(button);
    expect(sheet.getByRole('button', { name: 'Buying...' })).toHaveProperty('disabled', true);
    await act(async () => answer({ body: BOUGHT }));
    expect(sheet.getByText('7 NWR bought with pretend money')).toBeTruthy();
    expect(sent.filter(({ body }) => body.action === 'buy')).toHaveLength(1);
  });

  describe('closed before the answer, or with none', () => {
    const LOST = 'Checking what became of your last buy...';
    const actions = () => sent.map(({ body }) => body.action);
    const later = (seconds: number) => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + seconds * 1000 });
    const close = (sheet: ReturnType<typeof within>) => {
      fireEvent.click(sheet.getAllByRole('button', { name: 'Close' })[0]);
      expect(screen.queryByRole('dialog')).toBeNull();
    };
    const openAgain = async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Try it with pretend money' }));
      return within(await screen.findByRole('dialog', { name: 'Try it with pretend money' }));
    };
    /** A buy whose answer was lost, with the sheet then closed. */
    const lose = async () => {
      const sheet = await open();
      answers.push('lost');
      fireEvent.click(buyButton(sheet)!);
      expect(await sheet.findByText('Lyra did not get an answer.')).toBeTruthy();
      close(sheet);
    };

    it('closes while it is buying, and opened again waits for that buy and says it was bought', async () => {
      const sheet = await open();
      let answer: (value: { body: unknown }) => void = () => {};
      answers.push(new Promise((done) => { answer = done; }), { body: { ok: true, bought: true } });
      fireEvent.click(buyButton(sheet)!);
      close(sheet);
      const again = await openAgain();
      expect(again.getByText(LOST)).toBeTruthy();
      expect(buyButton(again)).toBeNull();
      expect(actions()).toEqual(['offer', 'buy']);
      await act(async () => answer({ body: BOUGHT }));
      expect(await again.findByText('7 NWR bought with pretend money')).toBeTruthy();
      expect(actions()).toEqual(['offer', 'buy', 'bought']);
      expect(sent[2].body).toEqual({ action: 'bought', id: OFFER.id, symbol: 'NWR', quantity: 7, token: 'token-7' });
      expect(sent.every(({ address }) => address === '/api/trading/paper-try')).toBe(true);
    });

    it('asks nothing while the server may still be buying, so "not bought" is never said too early', async () => {
      await lose();
      later(10);
      const again = await openAgain();
      expect(again.getByText(LOST)).toBeTruthy();
      expect(buyButton(again)).toBeNull();
      expect(actions()).toEqual(['offer', 'buy']);
    });

    it.each([
      ['a gateway answered', { status: 504, body: undefined }],
      ['Lyra cannot tell if it was saved', { body: { ok: false, saved: 'unsure', reason: 'Check your practice account.' } }],
      ['the server failed part way', { status: 500, body: { ok: false, reason: 'Check your practice account.' } }],
    ])('waits as long when %s, since the save may still land', async (_what, answer) => {
      const sheet = await open();
      answers.push(answer);
      fireEvent.click(buyButton(sheet)!);
      expect(await sheet.findByRole('link', { name: 'Open your practice account' })).toBeTruthy();
      close(sheet);
      later(10);
      const again = await openAgain();
      expect(again.getByText(LOST)).toBeTruthy();
      expect(actions()).toEqual(['offer', 'buy']);
      expect(buyButton(again)).toBeNull();
    });

    it('offers a new buy only once it is known that the last one bought nothing', async () => {
      await lose();
      later(60);
      answers.push({ body: { ok: true, bought: false } }, { body: OFFER });
      const again = await openAgain();
      await waitFor(() => expect(buyButton(again)).toBeTruthy());
      expect(actions()).toEqual(['offer', 'buy', 'bought', 'offer']);
    });

    it('offers no buy while it cannot tell, however often it is opened or tried', async () => {
      await lose();
      later(60);
      answers.push({ status: 503, body: { ok: false, reason: 'Lyra could not check your last buy just now.' } }, 'lost', { body: { ok: true, bought: true } });
      const again = await openAgain();
      expect(await again.findByText('Lyra could not check your last buy just now.')).toBeTruthy();
      expect(buyButton(again)).toBeNull();
      close(again);
      const third = await openAgain();
      fireEvent.click(await third.findByRole('button', { name: 'Try again' }));
      expect(await third.findByText('7 NWR bought with pretend money')).toBeTruthy();
      expect(actions()).toEqual(['offer', 'buy', 'bought', 'bought', 'bought']);
    });

    it('still knows of the buy after a sign-out: another reader gets their own offer, and its maker is asked about it', async () => {
      await lose();
      later(60);
      answers.push({ body: { ok: false, notYours: true, reason: 'This order was not checked, so nothing was bought.' } }, { body: OFFER });
      const other = await openAgain();
      await waitFor(() => expect(buyButton(other)).toBeTruthy());
      close(other);
      answers.push({ body: { ok: true, bought: true } });
      const maker = await openAgain();
      expect(await maker.findByText('7 NWR bought with pretend money')).toBeTruthy();
    });

    it('asks about nothing once the reader was told how it ended', async () => {
      const sheet = await open();
      answers.push({ body: BOUGHT });
      fireEvent.click(buyButton(sheet)!);
      fireEvent.click(await sheet.findByRole('button', { name: 'Done' }));
      answers.push({ body: OFFER });
      const again = await openAgain();
      await waitFor(() => expect(buyButton(again)).toBeTruthy());
      expect(actions()).toEqual(['offer', 'buy', 'offer']);
    });
  });

  it('never says bought when the save failed, and can be pressed again', async () => {
    const sheet = await open();
    answers.push({ body: { ok: false, saved: 'not_saved', reason: 'Nothing was bought because Lyra could not save it, so try again.' } });
    fireEvent.click(buyButton(sheet)!);
    expect(await sheet.findByText('Nothing was bought because Lyra could not save it, so try again.')).toBeTruthy();
    expect(sheet.queryByText(/ bought with pretend money/)).toBeNull();
    expect(buyButton(sheet)).toHaveProperty('disabled', false);
  });

  it('keeps Buy after too many tries, because nothing was saved', async () => {
    const sheet = await open();
    const reason = 'Nothing was bought because of too many tries in a minute, so wait a moment and try again.';
    answers.push({ status: 429, body: { ok: false, reason } });
    fireEvent.click(buyButton(sheet)!);
    expect(await sheet.findByText(reason)).toBeTruthy();
    expect(buyButton(sheet)).toHaveProperty('disabled', false);
    expect(sheet.queryByRole('link', { name: 'Open your practice account' })).toBeNull();
  });

  it.each([
    ['the answer never came', 'lost' as const, 'Lyra did not get an answer.'],
    ['Lyra cannot tell if it was saved', { body: { ok: false, saved: 'unsure', reason: 'Check your practice account.' } }, 'Check your practice account.'],
    ['the server failed part way', { status: 500, body: { ok: false, reason: 'Check your practice account.' } }, 'Check your practice account.'],
    ['a 502 is not in Lyra\'s words', { status: 502, body: undefined }, 'Lyra did not get an answer.'],
    ['it timed out, which can come after the save', { status: 504, body: undefined }, 'Lyra did not get an answer.'],
    ['the answer was cut off part way', { status: 200, body: undefined }, 'Lyra did not get an answer.'],
  ])('sends a person to their practice account, and not to buy again, when %s', async (_what, answer, words) => {
    const sheet = await open();
    answers.push(answer);
    fireEvent.click(buyButton(sheet)!);
    expect(await sheet.findByText(words)).toBeTruthy();
    expect(buyButton(sheet)).toBeNull();
    expect(sheet.getByRole('link', { name: 'Open your practice account' }).getAttribute('href')).toBe('/paper-bot');
    // Another amount is a new check, and a new check would offer to buy again.
    fireEvent.click(sheet.getByRole('radio', { name: 'A$500' }));
    expect(buyButton(sheet)).toBeNull();
    expect(sheet.getByText(words)).toBeTruthy();
  });

  it('shows the new cost, and buys nothing, when the price has gone up', async () => {
    const sheet = await open();
    answers.push({ body: { ok: false, checkAgain: true, reason: 'Nothing was bought because the price has gone up since you checked.' } });
    answers.push({ body: { ...OFFER, id: 'intent_NWR_1798153300000', sizes: [size(500, 3, 420), size(1000, 6, 835), size(2000, 14, 1930)] } });
    fireEvent.click(buyButton(sheet)!);
    await waitFor(() => expect(buyButton(sheet)?.textContent).toBe('Buy 6 with pretend money'));
    expect(sheet.getByText('Nothing was bought because the price has gone up since you checked.')).toBeTruthy();
    expect(sheet.queryByText(/ bought with pretend money/)).toBeNull();
  });

  it('will not buy with a stop above the price or a target below it', async () => {
    const sheet = await open();
    fireEvent.change(sheet.getByRole('textbox', { name: 'Stop (US$)' }), { target: { value: '90' } });
    expect(sheet.getByText('Needs to be below the price.')).toBeTruthy();
    expect(buyButton(sheet)).toHaveProperty('disabled', true);
    fireEvent.change(sheet.getByRole('textbox', { name: 'Stop (US$)' }), { target: { value: '' } });
    fireEvent.change(sheet.getByRole('textbox', { name: 'Target (US$)' }), { target: { value: 'soon' } });
    expect(sheet.getByText('Enter a price.')).toBeTruthy();
    expect(buyButton(sheet)).toHaveProperty('disabled', true);
  });

  const ABOVE = 'Needs to be above the price.';
  const targetOf = (sheet: ReturnType<typeof within>) => sheet.getByRole('textbox', { name: 'Target (US$)' });
  const type = (box: HTMLElement, value: string) => fireEvent.change(box, { target: { value } });

  const pause = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

  it.each([[84.1, ['1', '10', '100']], [5.2, ['1', '12']]])('at %s, does not call a target wrong while it is typed, and keeps Buy off until it is right', async (price, keys) => {
    const sheet = await open({ ...OFFER, price });
    for (const text of keys) {
      type(targetOf(sheet), text);
      expect(sheet.queryByRole('alert')).toBeNull();
      expect(buyButton(sheet)).toHaveProperty('disabled', text !== keys.at(-1));
    }
  });

  it('says so when the box is left', async () => {
    const sheet = await open();
    type(targetOf(sheet), '80');
    expect(sheet.queryByText(ABOVE)).toBeNull();
    fireEvent.blur(targetOf(sheet));
    expect(sheet.getByText(ABOVE)).toBeTruthy();
  });

  it('says so a second after the last key, counted again from each key', async () => {
    const sheet = await open();
    vi.useFakeTimers();
    type(targetOf(sheet), '1');
    await pause(900);
    type(targetOf(sheet), '10');
    await pause(900);
    expect(sheet.queryByText(ABOVE)).toBeNull();
    await pause(100);
    expect(sheet.getByText(ABOVE)).toBeTruthy();
    type(targetOf(sheet), '100');
    expect(sheet.queryByText(ABOVE)).toBeNull();
    expect(buyButton(sheet)).toHaveProperty('disabled', false);
  });

  it('is heard once by a screen reader, however many times the person pauses', async () => {
    const sheet = await open();
    vi.useFakeTimers();
    // An alert is read out when it appears and when its words change, so both are counted.
    const heard: string[] = [];
    const watch = new MutationObserver((changes) => {
      for (const { type: kind, target, addedNodes } of changes) {
        const node = kind === 'characterData' ? target.parentElement : [...addedNodes].map((added) => (added instanceof Element ? added : added.parentElement)).find((part) => part?.closest('[role="alert"]') || part?.querySelector('[role="alert"]'));
        const alert = node?.closest('[role="alert"]') ?? node?.querySelector('[role="alert"]');
        if (alert) heard.push(alert.textContent!);
      }
    });
    watch.observe(document.body, { childList: true, characterData: true, subtree: true });
    for (const text of ['1', '10', '1', '10']) {
      type(targetOf(sheet), text);
      await pause(1500);
    }
    fireEvent.blur(targetOf(sheet));
    await pause(1500);
    expect(heard).toEqual([ABOVE]);
    type(targetOf(sheet), '100');
    await pause(1500);
    watch.disconnect();
    expect(heard).toEqual([ABOVE]);
  });

  it('keeps saying so until the number is right, then stops at once', async () => {
    const sheet = await open();
    type(targetOf(sheet), '80');
    fireEvent.blur(targetOf(sheet));
    type(targetOf(sheet), '8');
    expect(sheet.getByText(ABOVE)).toBeTruthy();
    type(targetOf(sheet), '85');
    expect(sheet.queryByText(ABOVE)).toBeNull();
    expect(buyButton(sheet)).toHaveProperty('disabled', false);
    // Typed again from the start, it waits again.
    type(targetOf(sheet), '');
    type(targetOf(sheet), '9');
    expect(sheet.queryByText(ABOVE)).toBeNull();
  });

  it('lets a price under a dollar be typed, and takes "90." as 90', async () => {
    const sheet = await open({ ...OFFER, price: 0.045 });
    for (const start of ['0', '0.', '0.0']) {
      type(targetOf(sheet), start);
      expect(sheet.queryByText('Enter a price.')).toBeNull();
      expect(buyButton(sheet)).toHaveProperty('disabled', true);
    }
    fireEvent.blur(targetOf(sheet));
    expect(sheet.getByText('Enter a price.')).toBeTruthy();
    type(targetOf(sheet), '0.5');
    expect(sheet.queryByText('Enter a price.')).toBeNull();
    cleanup();
    const dearer = await open();
    type(targetOf(dearer), '90.');
    expect(dearer.queryByText('Enter a price.')).toBeNull();
    expect(buyButton(dearer)).toHaveProperty('disabled', false);
  });

  it('promises no result on a copy of Lyra that keeps none', async () => {
    const sheet = await open();
    answers.push({ body: { ...BOUGHT, checks: null } });
    fireEvent.click(buyButton(sheet)!);
    expect(await sheet.findByText('This copy of Lyra keeps it until it restarts.')).toBeTruthy();
    expect(sheet.queryByRole('link', { name: 'See it in Track Record' })).toBeNull();
  });
});

describe('from a plan', () => {
  const PLAN = { shares: 2, stop: 77.4, target: 98 };
  const planned = (shares: number, cost: number) => ({ ...OFFER, sizes: [size(null, shares, cost)] });

  it('brings its own shares, stop and target, and asks for no amount', async () => {
    const sheet = await open(planned(2, 263.64), PLAN);
    expect(sent[0].body).toEqual({ action: 'offer', symbol: 'NWR', shares: 2 });
    expect(sheet.queryByText('How much pretend money')).toBeNull();
    expect(sheet.getByRole('textbox', { name: 'Shares, from your plan' })).toHaveProperty('value', '2');
    expect(sheet.getByRole('textbox', { name: 'Stop (US$)' })).toHaveProperty('value', '77.40');
    expect(sheet.getByText('Buys 2 shares')).toBeTruthy();
    answers.push({ body: { ...BOUGHT, order: { symbol: 'NWR', quantity: 2 } } });
    fireEvent.click(buyButton(sheet)!);
    await sheet.findByText('2 NWR bought with pretend money');
    expect(sent[1].body).toMatchObject({ quantity: 2, upTo: planned(2, 263.64).sizes[0].costOwn, idea: { cameFrom: 'plan', stopPrice: 77.4, targetPrice: 98 } });
  });

  it("says at once that the plan's own target is no longer above the price", async () => {
    const sheet = await open(planned(2, 263.64), { ...PLAN, target: 8 });
    expect(sheet.getByText('Needs to be above the price.')).toBeTruthy();
    expect(buyButton(sheet)).toHaveProperty('disabled', true);
  });

  it('offers the second view again only once a changed number of shares is priced', async () => {
    const sheet = await open(planned(2, 263.64), PLAN);
    const link = () => sheet.queryByRole('button', { name: 'How the dollar changes this' });
    expect(link()).toBeTruthy();
    answers.push({ body: planned(4, 522.3) });
    fireEvent.change(sheet.getByRole('textbox', { name: 'Shares, from your plan' }), { target: { value: '4' } });
    // The old count's sum is never shown under a new count.
    expect(link()).toBeNull();
    expect(await sheet.findByText('A$522')).toBeTruthy();
    expect(link()).toBeTruthy();
  });

  it('prices a changed number of shares before it can be bought', async () => {
    const sheet = await open(planned(2, 263.64), PLAN);
    answers.push({ body: planned(4, 522.3) });
    fireEvent.change(sheet.getByRole('textbox', { name: 'Shares, from your plan' }), { target: { value: '4' } });
    expect(buyButton(sheet)).toHaveProperty('disabled', true);
    expect(await sheet.findByText('A$522')).toBeTruthy();
    expect(buyButton(sheet)).toHaveProperty('disabled', false);
    expect(sent[1].body).toEqual({ action: 'offer', symbol: 'NWR', shares: 4 });
  });

  it('stays on what was bought when the number is typed over while it is buying', async () => {
    const sheet = await open(planned(2, 263.64), PLAN);
    let answer: (value: { body: unknown }) => void = () => {};
    answers.push(new Promise((done) => { answer = done; }), { body: planned(4, 522.3) });
    fireEvent.click(buyButton(sheet)!);
    fireEvent.change(sheet.getByRole('textbox', { name: 'Shares, from your plan' }), { target: { value: '4' } });
    await act(async () => { await new Promise((rest) => setTimeout(rest, 600)); });
    await act(async () => answer({ body: { ...BOUGHT, order: { symbol: 'NWR', quantity: 2 } } }));
    await act(async () => { await new Promise((rest) => setTimeout(rest, 600)); });
    expect(sheet.getByText('2 NWR bought with pretend money')).toBeTruthy();
    expect(buyButton(sheet)).toBeNull();
    expect(sent.map(({ body }) => body.action)).toEqual(['offer', 'buy']);
  });

  it('says when it costs more than the practice cash', async () => {
    const refused = { headline: 'More than your practice cash.', line: 'It costs A$14,020.00 with the fee, and you have A$10,000.00.' };
    const sheet = await open({ ...OFFER, sizes: [size(null, 110, 14_020, { token: null, refused })] }, { shares: 110 });
    expect(sheet.getByText(refused.headline)).toBeTruthy();
    expect(sheet.getByText(refused.line)).toBeTruthy();
    expect(buyButton(sheet)).toBeNull();
  });
});

describe('the exchange rate on the sheet (practice-trade-currency-v3.html)', () => {
  const LINE = { ok: true, days: ['2026-09-23', '2026-10-15', '2026-11-06', '2026-12-23'], audPerUsd: [1.52, 1.48, 1.56, 1.5385], source: 'European Central Bank', worked: 'Worked out by Lyra from euro rates' };
  const toTheDollar = async (answer: unknown) => {
    const sheet = await open();
    answers.push({ body: answer });
    fireEvent.click(sheet.getByRole('button', { name: 'How the dollar changes this' }));
    await screen.findByRole('dialog', { name: 'The dollar and this trade' });
    return sheet;
  };

  it('says the shares in their own currency and the rate with its day, under what it costs', async () => {
    const sheet = await open();
    expect(sheet.getByText('US$588.70 of shares.')).toBeTruthy();
    expect(sheet.getByText("US$1 = A$1.5385, Yahoo Finance's rate for Wed 23 Dec.")).toBeTruthy();
    expect(sheet.getByText('Price from Yahoo Finance.')).toBeTruthy();
    // Nothing more is asked for until the second view is opened.
    expect(sent).toHaveLength(1);
  });

  it("says there is no exchange for a share priced in the account's own currency, and offers no second view", async () => {
    const sheet = await open({ ...OFFER, currency: 'AUD', rate: null });
    expect(sheet.getByText('Priced in Australian dollars, so there is no exchange.')).toBeTruthy();
    expect(sheet.queryByRole('button', { name: 'How the dollar changes this' })).toBeNull();
  });

  it("one tap down: the sum at the rate the buy uses, three months of the rate named as the bank's, and the way back", async () => {
    const sheet = await toTheDollar(LINE);
    expect(sent.at(-1)).toEqual({ address: '/api/trading/paper-try', body: { action: 'dollar' } });
    // 7 at US$84.10 is US$588.70, A$905.71 at 1.5385. The rest of the A$911.19 is the costs, so the rows add up.
    for (const text of ['US$588.70 at A$1.5385', 'A$905.71', 'A$5.48', 'A$911.19', 'Fee', "Rate used: US$1 = A$1.5385, Yahoo Finance's rate for Wed 23 Dec.", 'If the Australian dollar rises 5%', 'These shares are worth A$863, with no change in the share price.', 'No real money and no real order.']) {
      expect(sheet.getByText(text)).toBeTruthy();
    }
    // The first day is said as the app says any day: a runner's own short word for September is 'Sep' or 'Sept'.
    expect((await sheet.findByRole('img')).getAttribute('aria-label')).toBe(`From ${dayInWords('2026-09-23').replace(/^\S+ /, '')} to 23 Dec: A$1.52 at the start and A$1.54 at the end, between A$1.48 and A$1.56.`);
    expect(sheet.getByText('European Central Bank daily rates to Wed 23 Dec.')).toBeTruthy();
    expect(sheet.getByText('Worked out by Lyra from euro rates.')).toBeTruthy();
    // Nothing in this view buys.
    expect(buyButton(sheet)).toBeNull();
    fireEvent.click(sheet.getByRole('button', { name: 'Back to the trade' }));
    await screen.findByRole('dialog', { name: 'Try it with pretend money' });
    expect(buyButton(sheet)?.textContent).toBe('Buy 7 with pretend money');
    expect(sent.filter(({ body }) => body.action === 'buy')).toEqual([]);
    // The reader's place is back on the link that opened the view.
    expect(document.activeElement).toBe(sheet.getByRole('button', { name: 'How the dollar changes this' }));
  });

  it('keeps the sum, and draws no line, when the three months cannot be read', async () => {
    const sheet = await toTheDollar({ ok: false });
    expect(await sheet.findByText('The three-month line could not be read just now.')).toBeTruthy();
    expect(sheet.getByText('The sum below does not need it.')).toBeTruthy();
    expect(sheet.queryByRole('img')).toBeNull();
    expect(sheet.getByText('A$911.19')).toBeTruthy();
  });

  it('names the exchange in the costs when the buy paid a currency cost', async () => {
    const sheet = await open({ ...OFFER, sizes: [size(1000, 7, 911.19, { currencyCost: 1.82 })] });
    answers.push({ body: LINE });
    fireEvent.click(sheet.getByRole('button', { name: 'How the dollar changes this' }));
    expect(await sheet.findByText('Fee and exchange')).toBeTruthy();
  });
});
