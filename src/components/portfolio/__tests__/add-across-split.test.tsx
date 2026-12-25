// @vitest-environment jsdom
/** Adding shares when a split came between the two buys: both are counted in today's shares, or nothing is added and the reader is told why. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { holdingSplit, longDate, type SplitActions } from '@/lib/holding-splits';

const read = vi.hoisted(() => ({ actions: null as unknown, price: 110 as number | null }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('@/lib/request-quote', () => ({ requestTickerLookup: async () => new Response(JSON.stringify({ valid: true, price: read.price })) }));
vi.mock('@/lib/request-holding-actions', () => ({ requestHoldingActions: async () => read.actions }));

import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { loadLocalHoldings, saveLocalHoldings, type LocalHolding } from '@/lib/local-portfolio';

const TODAY = '2026-12-24';
const split: SplitActions = {
  splits: [{ date: '2026-06-10', factor: 10, label: '10-for-1' }],
  closes: { '2025-03-03': 100, '2026-05-01': 104, '2026-07-01': 108 },
};
/** "10 June 2026", or as this machine shortens it. */
const SPLIT_DAY = longDate('2026-06-10');
const OLD: LocalHolding = { symbol: 'NVDA', quantity: 5, averageBuyPrice: 1000, purchaseDate: '2025-03-03', brokerageFee: 9.5, notes: 'Long term' };

const held = () => loadLocalHoldings()[0]!;
/** The shares every screen shows for what is saved: the saved count, times a split still missing from it. */
const counted = (actions = split) => {
  const now = held();
  const found = holdingSplit({ purchaseDate: now.purchaseDate, averagePrice: now.averageBuyPrice, countedOn: now.countedOn }, actions, TODAY);
  return found?.state === 'unknown' ? 'unknown' : now.quantity * (found?.state === 'before' ? found.factor : 1);
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T02:00:00Z`));
  window.localStorage.clear();
  vi.stubGlobal('fetch', async () => new Response('{}'));
  read.actions = { NVDA: split };
  read.price = 110;
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function add(saved: LocalHolding, typed: Record<string, string>) {
  saveLocalHoldings([saved]);
  const { container } = render(<AddHoldingForm />);
  for (const [name, value] of Object.entries({ symbol: 'NVDA', ...typed })) fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
  fireEvent.submit(container.querySelector('form')!);
  fireEvent.click(await screen.findByText(`Add ${typed.quantity} more`));
  const words = await waitFor(() => {
    const said = screen.queryByRole('alert') ?? screen.queryByRole('status');
    if (!said?.textContent) throw new Error('nothing said yet');
    return said.textContent;
  });
  return words;
}

describe('shares saved before the split', () => {
  it.each([['1', 51], ['2', 52]])('and %s more bought today make %i, not ten times the new ones', async (quantity, total) => {
    const said = await add(OLD, { quantity, averageBuyPrice: '110' });
    expect(counted()).toBe(total);
    expect(held()).toMatchObject({ quantity: total, purchaseDate: '2025-03-03', brokerageFee: 9.5, notes: 'Long term', countedOn: TODAY });
    expect(held().averageBuyPrice).toBeCloseTo((5000 + Number(quantity) * 110) / total, 5);
    expect(said).toBe(`Added ${quantity} more NVDA, counted in today's shares after its 10-for-1 split on ${SPLIT_DAY}, so you hold ${total} now`);
  });

  it('and more from before it too, dated or priced so, are both counted in today\'s', async () => {
    await add(OLD, { quantity: '2', averageBuyPrice: '1040', purchaseDate: '2026-05-01' });
    expect(counted()).toBe(70);
    cleanup();
    await add(OLD, { quantity: '2', averageBuyPrice: '1100' });
    expect(counted()).toBe(70);
  });

  it('and more with no day at a price from neither side are not added', async () => {
    const said = await add(OLD, { quantity: '2', averageBuyPrice: '400' });
    expect(said).toBe(`NVDA had a 10-for-1 split on ${SPLIT_DAY}, and Lyra can't tell if the 2 you typed are from before that, so nothing was added: type their purchase date.`);
    expect(held()).toEqual(OLD);
  });
});

it('counts new shares typed from before the split beside a holding bought after it', async () => {
  await add({ symbol: 'NVDA', quantity: 20, averageBuyPrice: 108, purchaseDate: '2026-07-01' }, { quantity: '2', averageBuyPrice: '1040', purchaseDate: '2026-05-01' });
  expect(held()).toMatchObject({ quantity: 40, purchaseDate: '2026-05-01', countedOn: TODAY });
  expect(counted()).toBe(40);
});

it('brings a count kept from an earlier trade forward when a later split came between', async () => {
  const saved = { symbol: 'NVDA', quantity: 5, averageBuyPrice: 300, purchaseDate: '2025-03-03', countedOn: '2026-05-01' };
  await add(saved, { quantity: '20', averageBuyPrice: '110' });
  expect(counted()).toBe(70);
});

describe('nothing is added, and the reader is told', () => {
  it('when the saved shares could be from either side of the split', async () => {
    const saved = { ...OLD, averageBuyPrice: 400 };
    const said = await add(saved, { quantity: '2', averageBuyPrice: '110' });
    expect(said).toBe(`NVDA had a 10-for-1 split on ${SPLIT_DAY}, and Lyra can't tell if your 5 saved shares are from before that, so nothing was added: type your total in today's shares and choose Replace.`);
    expect(held()).toEqual(saved);
  });

  it('and a holding saved with no purchase date is told that adding the date is one way on', async () => {
    // Paid about nine times today's price, with no day: it could be from before the split, and nothing says so.
    const saved: LocalHolding = { symbol: 'NVDA', quantity: 5, averageBuyPrice: 1000 };
    const said = await add(saved, { quantity: '2', averageBuyPrice: '110' });
    expect(said).toBe(`NVDA had a 10-for-1 split on ${SPLIT_DAY}, and Lyra can't tell if your 5 saved shares are from before that, so nothing was added: add their purchase date in Holdings, or type your total in today's shares and choose Replace.`);
    expect(held()).toEqual(saved);
  });

  it('when a typed day is before the split and the price fits neither side', async () => {
    const said = await add(OLD, { quantity: '2', averageBuyPrice: '400', purchaseDate: '2026-05-01' });
    expect(said).toBe(`NVDA had a 10-for-1 split on ${SPLIT_DAY}, and Lyra can't tell if the 2 you typed are from before that, so nothing was added: type them in today's shares and price.`);
    expect(held()).toEqual(OLD);
  });

  it.each([['the read failed', null], ['the splits are not known', { NVDA: { splits: [], closes: {}, splitsKnown: false } }]])('when %s', async (_why, actions) => {
    read.actions = actions;
    const said = await add(OLD, { quantity: '2', averageBuyPrice: '110' });
    expect(said).toBe('Could not check NVDA for share splits right now, so nothing was added: try again in a minute.');
    expect(held()).toEqual(OLD);
  });
});

it('adds as typed when no split came between', async () => {
  read.actions = { NVDA: { splits: [], closes: {} } };
  expect(await add({ ...OLD, averageBuyPrice: 100 }, { quantity: '5', averageBuyPrice: '110' })).toBe('Added 5 more NVDA');
  expect(held()).toEqual({ ...OLD, quantity: 10, averageBuyPrice: 105 });
});
