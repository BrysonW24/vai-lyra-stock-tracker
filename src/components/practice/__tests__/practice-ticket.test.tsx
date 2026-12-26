// @vitest-environment jsdom
/** "Propose a practice trade" from the practice account to a pretend buy, against the answers the server gives (route.test.ts checks those). */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const found = vi.hoisted(() => ({ stocks: [] as Array<{ symbol: string; name: string; scored?: boolean }> }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: (query: string) => (query.trim() ? found.stocks : []) }));
vi.mock('@/components/Insight', () => ({ Insight: () => null }));

import { PaperBotView } from '@/components/paper-bot/PaperBotView';
import type { PaperTryOffer, PaperTrySize } from '@/lib/trading/paper-try';

const size = (amount: number, shares: number, cost: number, over: Partial<PaperTrySize> = {}): PaperTrySize => ({
  amount, shares, cost, costOwn: cost, currencyCost: 0, cashLeft: 10_000 - cost, accountShare: shares ? 9 : null, mostShares: false, token: shares ? `token-${shares}` : null, ...over,
});
const OFFER: PaperTryOffer = {
  ok: true, id: 'intent_NWR_1798153200000', symbol: 'NWR', company: 'Northwind Robotics', price: 190, priceFrom: 'Yahoo Finance', currency: 'USD',
  from: { sessions: [{ market: 'US', open: false, day: '2026-12-08' }] },
  move: { text: '+0.8% on Tuesday', tone: 'up' }, reasons: [], risk: { fact: 'Its biggest fall in the past year was 23%.', from: 'Yahoo' },
  account: 'USD', cash: 10_000, rate: null, oneCosts: 193.19, smallest: 500,
  sizes: [size(500, 2, 383.38), size(1000, 5, 953.95), size(2000, 10, 1904.9)],
};
const BOUGHT = { ok: true, order: { symbol: 'NWR', quantity: 5 }, checks: { index: 'QQQ', days: [{ days: 5, on: '2027-01-04' }] } };
const ACCOUNT = {
  positions: [], totalInvested: 0, marketValue: 0, unrealisedPnl: 0, unrealisedPnlPct: 0, openPositions: 0, fillCount: 0, startingEquity: 10_000, equity: 10_000,
  equityCurve: [], realisedPnl: 0, closedTrades: 0, winRate: 0, avgWin: 0, avgLoss: 0, expectancy: 0, dataSource: 'persisted', currency: 'USD',
};

type Answer = { status?: number; body: unknown } | 'lost' | Promise<{ status?: number; body: unknown }>;
let answers: Answer[];
let sent: Array<{ address: string; body?: Record<string, unknown> }>;
let account: Record<string, unknown>;
beforeEach(() => {
  window.sessionStorage.clear();
  answers = [];
  sent = [];
  account = ACCOUNT;
  found.stocks = [{ symbol: 'NWR', name: 'Northwind Robotics', scored: true }, { symbol: 'NWRX', name: 'Northwind Exploration', scored: false }];
  vi.stubGlobal('fetch', vi.fn(async (address: string, init?: { body?: string }) => {
    sent.push({ address, body: init?.body ? JSON.parse(init.body) : undefined });
    if (address === '/api/trading/paper-account') return Response.json(account);
    if (address === '/api/trading/notifications') return Response.json({ flags: [], channels: [] });
    const next = await answers.shift();
    if (!next || next === 'lost') throw new TypeError('Failed to fetch');
    return { status: next.status ?? 200, json: async () => next.body };
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const tries = () => sent.filter(({ address }) => address === '/api/trading/paper-try').map(({ body }) => body);
const openTicket = async () => {
  render(<PaperBotView />);
  await screen.findByText('No pretend trades yet');
  fireEvent.click(button('Propose a practice trade')!);
};
const pick = async (...given: Answer[]) => {
  answers.push(...given);
  await openTicket();
  fireEvent.change(screen.getByRole('textbox', { name: 'Which company?' }), { target: { value: 'north' } });
  fireEvent.click(button(/Northwind Robotics/)!);
  await waitFor(() => expect(screen.queryByText(/^Reading the price/)).toBeNull());
};

describe('picking a company', () => {
  it('opens on the search, says it is pretend, and asks for no price until a company is picked', async () => {
    await openTicket();
    expect(screen.getByRole('heading', { level: 1, name: 'Practice trade' })).toBeTruthy();
    expect(screen.getByText('Pretend money')).toBeTruthy();
    expect(screen.getByText('No real money and no real order.')).toBeTruthy();
    expect(tries()).toEqual([]);
    fireEvent.change(screen.getByRole('textbox', { name: 'Which company?' }), { target: { value: 'north' } });
    expect(screen.getByText('Northwind Exploration, not scored yet')).toBeTruthy();
    expect(tries()).toEqual([]);
  });

  it('shows nothing that does not work yet: no Sell, no Short and no other order type', async () => {
    await pick({ body: OFFER });
    for (const name of [/sell/i, /short/i, /limit/i, /stop/i]) expect(button(name)).toBeNull();
    expect(screen.queryByRole('radio', { name: /sell|short/i })).toBeNull();
  });

  it('takes the company typed in full when Enter is pressed, and says so when there is none', async () => {
    answers.push({ body: { ...OFFER, symbol: 'NWRX' } });
    await openTicket();
    const box = screen.getByRole('textbox', { name: 'Which company?' });
    fireEvent.change(box, { target: { value: 'nwrx' } });
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(tries()).toEqual([{ action: 'offer', symbol: 'NWRX' }]));
    cleanup();
    found.stocks = [];
    await openTicket();
    fireEvent.change(screen.getByRole('textbox', { name: 'Which company?' }), { target: { value: 'zzz' } });
    expect(screen.getByText('No match yet.')).toBeTruthy();
  });
});

describe('buying', () => {
  it('shows the price with its day, and what the amount buys and costs', async () => {
    await pick({ body: OFFER });
    for (const words of ['Northwind Robotics', 'US$190.00', 'Buys 5 shares', 'With the fee', 'US$953.95']) expect(screen.getByText(words)).toBeTruthy();
    expect(document.querySelector('[data-price-from]')!.textContent).toMatch(/^Prices: Yahoo Finance, .*(8 Dec|Tuesday).*close$/);
    // It warns as much as the two-tap sheet: the fact against the trade, whose it is, and how big it would be.
    const risk = within(screen.getByRole('region', { name: 'What could go wrong' }));
    expect(risk.getByText('Its biggest fall in the past year was 23%.')).toBeTruthy();
    expect(risk.getByText('Yahoo')).toBeTruthy();
    expect(document.querySelector('[data-account-share]')!.textContent).toBe('NWR would be 9% of your practice account.');
    expect(screen.getByText('Buys now, at the latest price.')).toBeTruthy();
    fireEvent.click(screen.getByRole('radio', { name: 'US$2,000' }));
    expect(screen.getByText('US$1,904.90')).toBeTruthy();
    expect(button('Buy 10 with pretend money')).toBeTruthy();
  });

  it('buys the order it was given as the reader\'s own idea, asks no AI, and reads the account again after', async () => {
    await pick({ body: OFFER }, { body: BOUGHT });
    fireEvent.click(button('Buy 5 with pretend money')!);
    expect(await screen.findByText('5 NWR bought with pretend money')).toBeTruthy();
    expect(tries()).toEqual([
      { action: 'offer', symbol: 'NWR' },
      { action: 'buy', id: OFFER.id, symbol: 'NWR', quantity: 5, token: 'token-5', upTo: 1000, idea: { cameFrom: 'own_idea' } },
    ]);
    expect(sent.some(({ address }) => address.startsWith('/api/trading/paper-bot') || address.startsWith('/api/ai'))).toBe(false);
    expect(screen.getByRole('link', { name: 'See it in Track Record' }).getAttribute('href')).toBe('/track-record#pretend-trades');
    const reads = () => sent.filter(({ address }) => address === '/api/trading/paper-account').length;
    const before = reads();
    fireEvent.click(button('Done')!);
    expect(await screen.findByRole('heading', { level: 1, name: 'Practice account' })).toBeTruthy();
    expect(reads()).toBe(before + 1);
  });

  it('buys once however often it is pressed, and stays while it buys', async () => {
    let release!: (answer: { body: unknown }) => void;
    await pick({ body: OFFER }, new Promise((done) => { release = done; }));
    const buy = button('Buy 5 with pretend money')!;
    fireEvent.click(buy);
    fireEvent.click(buy);
    fireEvent.click(button('Back')!);
    expect(button('Buying...')).toHaveProperty('disabled', true);
    await act(async () => release({ body: BOUGHT }));
    expect(await screen.findByText('5 NWR bought with pretend money')).toBeTruthy();
    expect(tries()).toHaveLength(2);
  });

  it('shows the new price when the old one has moved, and buys nothing by itself', async () => {
    const moved = { ...OFFER, price: 199, sizes: [size(500, 2, 401.4), size(1000, 4, 799.8), size(2000, 9, 1795.8)] };
    await pick({ body: OFFER }, { body: { ok: false, checkAgain: true, reason: 'Nothing was bought because the price has gone up since you checked.' } }, { body: moved });
    fireEvent.click(button('Buy 5 with pretend money')!);
    expect(await screen.findByText('US$199.00')).toBeTruthy();
    expect(screen.getByText(/the price has gone up since you checked/)).toBeTruthy();
    expect(tries().map((body) => body!.action)).toEqual(['offer', 'buy', 'offer']);
    expect(button('Buy 4 with pretend money')).toHaveProperty('disabled', false);
  });

  it.each([
    ['no answer', 'lost' as const],
    ['a save it is not sure of', { body: { ok: false, saved: 'unsure', reason: 'Lyra could not tell if that was saved.' } }],
    ['a server error', { status: 500, body: { ok: false, reason: 'Check your practice account before you try again, because Lyra could not finish that.' } }],
  ])('does not offer to buy again after %s, since it may have been bought', async (_what, answer) => {
    await pick({ body: OFFER }, answer);
    fireEvent.click(button('Buy 5 with pretend money')!);
    expect(await screen.findByRole('button', { name: 'Back to your practice account' })).toBeTruthy();
    expect(button(/^Buy /)).toBeNull();
    expect(button('Change company')).toBeNull();
  });
});

describe('opened again after a buy with no answer', () => {
  /** Buys, hears nothing, goes back to the account and picks the same company again. */
  const buyAndComeBack = async (asked: Answer, then: Answer[] = [], lost: Answer = 'lost') => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await pick({ body: OFFER }, lost);
    fireEvent.click(button('Buy 5 with pretend money')!);
    fireEvent.click(await screen.findByRole('button', { name: 'Back to your practice account' }));
    fireEvent.click(button('Propose a practice trade')!);
    fireEvent.change(screen.getByRole('textbox', { name: 'Which company?' }), { target: { value: 'north' } });
    fireEvent.click(button(/Northwind Robotics/)!);
    expect(await screen.findByText('Checking what became of your last buy...')).toBeTruthy();
    // It may still be on its way, so nothing is asked and nothing can be bought until its time has passed.
    expect(tries()).toHaveLength(2);
    expect(button(/^Buy /)).toBeNull();
    answers.push(asked, ...then);
    await act(async () => void (await vi.advanceTimersByTimeAsync(36_000)));
  };

  it('says it was bought when it was, and sends no second buy', async () => {
    await buyAndComeBack({ body: { ok: true, bought: true } });
    expect(await screen.findByText('5 NWR bought with pretend money')).toBeTruthy();
    expect(tries().map((body) => body!.action)).toEqual(['offer', 'buy', 'bought']);
    // The same order is asked about, by its own id.
    expect(tries()[2]).toEqual({ action: 'bought', id: OFFER.id, symbol: 'NWR', quantity: 5, token: 'token-5' });
  });

  it('offers a new buy once the server says nothing was bought', async () => {
    await buyAndComeBack({ body: { ok: true, bought: false } }, [{ body: OFFER }]);
    expect(await screen.findByRole('button', { name: 'Buy 5 with pretend money' })).toBeTruthy();
    expect(tries().map((body) => body!.action)).toEqual(['offer', 'buy', 'bought', 'offer']);
  });

  it.each<[string, Answer]>([
    ['a gateway answered', { status: 504, body: {} }],
    ['Lyra cannot tell if it was saved', { body: { ok: false, saved: 'unsure', reason: 'Check your practice account.' } }],
    ['the server failed part way', { status: 500, body: { ok: false, reason: 'Check your practice account.' } }],
  ])('waits as long when %s, since the save may still land', async (_, lost) => {
    await buyAndComeBack({ body: { ok: true, bought: true } }, [], lost);
    expect(await screen.findByText('5 NWR bought with pretend money')).toBeTruthy();
    expect(tries().map((body) => body!.action)).toEqual(['offer', 'buy', 'bought']);
  });

  it('offers no buy while it cannot tell', async () => {
    await buyAndComeBack('lost');
    expect(await screen.findByText('Lyra could not check your last buy just now.')).toBeTruthy();
    expect(screen.getByText('Check your practice account before you try again.')).toBeTruthy();
    expect(screen.queryByText('Nothing was bought and no new order was placed.')).toBeNull();
    expect(button(/^Buy /)).toBeNull();
  });
});

describe('someone not signed in', () => {
  it('is asked to sign in, and can see an example trade without an account', async () => {
    account = { ...ACCOUNT, dataSource: 'demo', signedOut: true };
    render(<PaperBotView guest />);
    await screen.findByText('No pretend trades yet');
    fireEvent.click(button('Propose a practice trade')!);
    expect(screen.getByText('Sign in to keep a pretend trade.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
    fireEvent.click(button('See an example trade')!);
    expect(screen.getByText('Practice tour.')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Ticker' })).toHaveProperty('value', 'AAPL');
    expect(tries()).toEqual([]);
  });
});

describe('an Australian account', () => {
  it('keeps the total in Australian dollars, says the currency cost is in it, and names the rate and its day', async () => {
    account = { ...ACCOUNT, currency: 'AUD' };
    await pick({ body: { ...OFFER, account: 'AUD', rate: { rate: 1.5385, day: '2026-12-08' }, sizes: [size(500, 1, 297.4, { costOwn: 193.3, currencyCost: 0.6 }), size(1000, 3, 885.2, { costOwn: 575.4, currencyCost: 1.8 })] } }, { body: BOUGHT });
    expect(screen.getByText('A$885.20')).toBeTruthy();
    expect(screen.getByText('With the fee and currency cost')).toBeTruthy();
    expect(screen.getByText(/US\$1 = A\$1\.5385, Yahoo Finance's rate for Tue 8 Dec/)).toBeTruthy();
    fireEvent.click(button('Buy 3 with pretend money')!);
    await waitFor(() => expect(tries()).toHaveLength(2));
    // The most it may cost is in the share's own currency.
    expect(tries()[1]!.upTo).toBeCloseTo(1000 / 1.5385, 6);
  });
});

describe('when it cannot be bought', () => {
  it('says so when no price was read, that nothing was bought, and tries again', async () => {
    await pick('lost', { body: OFFER });
    const said = screen.getByText('Lyra could not read a price just now.').closest('p')!;
    expect(within(said).getByText('Nothing was bought and no new order was placed.')).toBeTruthy();
    expect(button(/^Buy /)).toBeNull();
    fireEvent.click(button('Try again')!);
    expect(await screen.findByRole('button', { name: 'Buy 5 with pretend money' })).toBeTruthy();
  });

  it('gives the reason and another company when waiting is all that helps', async () => {
    await pick({ body: { ok: false, wait: true, reason: 'NWR has no score yet, so there is nothing to check it on.' } });
    expect(screen.getByText('NWR has no score yet, so there is nothing to check it on.')).toBeTruthy();
    expect(button('Try again')).toBeNull();
    fireEvent.click(button('Pick another company')!);
    expect(screen.getByRole('textbox', { name: 'Which company?' })).toBeTruthy();
  });

  it('gives the server\'s reason and both ways on when the price may be there a moment later', async () => {
    await pick({ body: { ok: false, reason: 'Lyra has no price for NWR right now.' } });
    expect(screen.getByText('Lyra has no price for NWR right now.')).toBeTruthy();
    expect(screen.getByText('Nothing was bought and no new order was placed.')).toBeTruthy();
    expect(button('Try again')).toBeTruthy();
    fireEvent.click(button('Change company')!);
    expect(screen.getByRole('textbox', { name: 'Which company?' })).toBeTruthy();
  });

  it('offers the amount that buys one share when the picked amount buys none', async () => {
    await pick({ body: { ...OFFER, oneCosts: 1406.2, sizes: [size(500, 0, 0), size(1000, 0, 0), size(2000, 1, 1406.2)] } });
    expect(document.body.textContent!.replace(/\s+/g, ' ')).toContain('One share costs US$1,406. That is more than US$1,000, so this buys nothing.');
    expect(button(/^Buy /)).toBeNull();
    fireEvent.click(button('Use US$2,000 instead')!);
    expect(button('Buy 1 with pretend money')).toBeTruthy();
  });

  it('says when there is too little practice cash, and leads back to the account', async () => {
    await pick({ body: { ...OFFER, cash: 312.4, sizes: [] } });
    expect(screen.getByText('You have US$312.40 of practice cash left.')).toBeTruthy();
    fireEvent.click(button('Back to your practice account')!);
    expect(screen.getByRole('heading', { level: 1, name: 'Practice account' })).toBeTruthy();
  });

  it('asks for a currency first when the account says it needs one after the ticket was opened', async () => {
    account = { ...ACCOUNT, needsCurrency: true };
    render(<PaperBotView />);
    // The button is there while the account is still being read.
    fireEvent.click(button('Propose a practice trade')!);
    expect(await screen.findByRole('link', { name: 'Set it in Your money' })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
