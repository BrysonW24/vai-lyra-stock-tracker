// @vitest-environment jsdom
/** Adding shares to a holding kept on this device keeps its purchase day, fee and note. Both people who can do it: Solo, and a visitor on Look around. */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const hoisted = vi.hoisted(() => ({ accounts: false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => hoisted.accounts, createSupabaseBrowserClient: () => null }));
vi.mock('@/lib/request-quote', () => ({ requestTickerLookup: async () => new Response(JSON.stringify({ valid: true })) }));

vi.mock('@/lib/request-holding-actions', () => ({ requestHoldingActions: async (symbol: string) => ({ [symbol]: { splits: [], closes: {} } }) }));

import { AddHoldingForm } from '@/components/portfolio/AddHoldingForm';
import { loadLocalHoldings, saveLocalHoldings, type LocalHolding } from '@/lib/local-portfolio';

const HELD: LocalHolding = { symbol: 'NVDA', quantity: 5, averageBuyPrice: 100, brokerageFee: 9.5, purchaseDate: '2025-03-03', notes: 'Long term' };
const sent = vi.fn(async (_url: string) => new Response(JSON.stringify({ ok: false, error: 'Sign in' })));

beforeEach(() => {
  hoisted.accounts = false;
  window.localStorage.clear();
  sent.mockClear();
  vi.stubGlobal('fetch', sent);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = 'lyra_demo=; max-age=0';
});

async function answer(held: LocalHolding, typed: Record<string, string>, choice: 'Add 3 more' | 'Replace with 3', noCost = false) {
  saveLocalHoldings([held]);
  const { container } = render(<AddHoldingForm />);
  if (noCost) fireEvent.click(screen.getByRole('checkbox'));
  for (const [name, value] of Object.entries({ symbol: 'NVDA', quantity: '3', ...typed })) fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
  fireEvent.submit(container.querySelector('form')!);
  fireEvent.click(await screen.findByText(choice));
  await waitFor(() => expect(loadLocalHoldings()[0]!.quantity).toBe(choice === 'Add 3 more' ? held.quantity + 3 : 3));
  return loadLocalHoldings()[0]!;
}

describe.each([['Solo', false], ['a visitor on Look around', true]])('%s adds shares to a holding', (_who, accounts) => {
  beforeEach(() => {
    hoisted.accounts = accounts;
    if (accounts) document.cookie = 'lyra_demo=1';
  });

  it('and its purchase day, fee and note stay as saved', async () => {
    const now = await answer(HELD, { averageBuyPrice: '200' }, 'Add 3 more');
    expect(now).toEqual({ ...HELD, quantity: 8, averageBuyPrice: 137.5 });
    // The ticker box reads its list of names; the holding itself is sent nowhere.
    expect(sent.mock.calls.map(([url]) => url).filter((url) => url.startsWith('/api/portfolio'))).toEqual([]);
  });
});

describe('what was typed with the new shares counts too', () => {
  it('adds the fee, keeps the first purchase day, and keeps both notes', async () => {
    const now = await answer(HELD, { averageBuyPrice: '200', brokerageFee: '5.2', purchaseDate: '2026-06-01', notes: 'Topped up' }, 'Add 3 more');
    expect(now).toMatchObject({ brokerageFee: 14.7, purchaseDate: '2025-03-03', notes: 'Long term; Topped up' });
  });

  it('takes the day typed when it is the earlier one', async () => {
    const now = await answer(HELD, { averageBuyPrice: '200', purchaseDate: '2024-02-01' }, 'Add 3 more');
    expect(now.purchaseDate).toBe('2024-02-01');
  });

  it('fills in a fee and a note the holding did not have, but not a day: the first shares have none saved', async () => {
    const now = await answer({ symbol: 'NVDA', quantity: 5, averageBuyPrice: 100 }, { averageBuyPrice: '200', brokerageFee: '5', purchaseDate: '2026-06-01', notes: 'Topped up' }, 'Add 3 more');
    expect(now).toEqual({ symbol: 'NVDA', quantity: 8, averageBuyPrice: 137.5, brokerageFee: 5, notes: 'Topped up' });
  });

  it('keeps the saved fee, day and note when the new shares have no cost', async () => {
    const now = await answer(HELD, {}, 'Add 3 more', true);
    expect(now).toEqual({ ...HELD, quantity: 8, averageBuyPrice: 0 });
  });
});

describe('a day typed for more of a holding that has none', () => {
  const DAY_NOT_SAVED = 'The 5 you hold have no purchase date saved, so adding will not save the date you typed.';
  async function asked(held: LocalHolding, purchaseDate: string) {
    saveLocalHoldings([held]);
    const { container } = render(<AddHoldingForm />);
    for (const [name, value] of Object.entries({ symbol: 'NVDA', quantity: '3', averageBuyPrice: '200', purchaseDate })) fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
    fireEvent.submit(container.querySelector('form')!);
    await screen.findByText('Add 3 more');
  }
  const NO_DAY: LocalHolding = { symbol: 'NVDA', quantity: 5, averageBuyPrice: 100 };

  it.each([['Solo', false], ['a visitor on Look around', true]])('is said not to be saved before %s chooses', async (_who, accounts) => {
    hoisted.accounts = accounts;
    if (accounts) document.cookie = 'lyra_demo=1';
    await asked(NO_DAY, '2026-06-01');
    expect(screen.getByText(DAY_NOT_SAVED)).toBeTruthy();
    expect(loadLocalHoldings()).toEqual([NO_DAY]);
  });

  it('is not mentioned when no day was typed, or the holding has one', async () => {
    await asked(NO_DAY, '');
    expect(screen.queryByText(DAY_NOT_SAVED)).toBeNull();
    cleanup();
    await asked(HELD, '2026-06-01');
    expect(screen.queryByText(DAY_NOT_SAVED)).toBeNull();
  });
});

describe('two notes too long to keep together', () => {
  const NOTE_NOT_ADDED = 'Your saved note and the one you typed are too long to keep together, so adding will keep only the saved one.';
  const typed = (notes: string) => ({ averageBuyPrice: '200', notes });

  it('keep the saved one whole, and the reader is told before choosing', async () => {
    const saved = { ...HELD, notes: 'a'.repeat(480) };
    saveLocalHoldings([saved]);
    const { container } = render(<AddHoldingForm />);
    for (const [name, value] of Object.entries({ symbol: 'NVDA', quantity: '3', ...typed('b'.repeat(19)) })) fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText(NOTE_NOT_ADDED)).toBeTruthy();
    fireEvent.click(screen.getByText('Add 3 more'));
    await waitFor(() => expect(loadLocalHoldings()[0]).toMatchObject({ quantity: 8, notes: saved.notes }));
  });

  it('are both kept, with nothing said, when they just fit', async () => {
    const now = await answer({ ...HELD, notes: 'a'.repeat(480) }, typed('b'.repeat(18)), 'Add 3 more');
    expect(now.notes).toBe(`${'a'.repeat(480)}; ${'b'.repeat(18)}`);
    expect(screen.queryByText(NOTE_NOT_ADDED)).toBeNull();
  });
});

it('Replace still puts what was typed in place of the whole record', async () => {
  const now = await answer(HELD, { averageBuyPrice: '200' }, 'Replace with 3');
  expect(now).toEqual({ symbol: 'NVDA', quantity: 3, averageBuyPrice: 200 });
});

describe('a note longer than a note holds', () => {
  const LONG = 'a'.repeat(501);
  const said = async () => {
    const words = await waitFor(() => {
      const line = screen.queryByRole('alert') ?? screen.queryByRole('status');
      if (!line?.textContent) throw new Error('nothing said yet');
      return line.textContent;
    });
    return words;
  };

  it('is not cut and saved: nothing is added, and the reader is told how long it is', async () => {
    const { container } = render(<AddHoldingForm />);
    for (const [name, value] of Object.entries({ symbol: 'NVDA', quantity: '3', averageBuyPrice: '120', notes: LONG })) fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
    fireEvent.submit(container.querySelector('form')!);
    expect(await said()).toBe('Your note is 501 letters and a note holds 500, so nothing was added: shorten it and add again.');
    expect(loadLocalHoldings()).toEqual([]);
    // What was typed is still in the box, whole, to shorten.
    expect((container.querySelector('input[name="notes"]') as HTMLInputElement).value).toBe(LONG);
  });

  it('is saved whole once it is 500 letters', async () => {
    const { container } = render(<AddHoldingForm />);
    const fits = 'a'.repeat(500);
    for (const [name, value] of Object.entries({ symbol: 'NVDA', quantity: '3', averageBuyPrice: '120', notes: fits })) fireEvent.change(container.querySelector(`input[name="${name}"]`)!, { target: { value } });
    fireEvent.submit(container.querySelector('form')!);
    await waitFor(() => expect(loadLocalHoldings()[0]?.notes).toBe(fits));
  });
});
