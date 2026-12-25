// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
const hoisted = vi.hoisted(() => ({ account: true }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => hoisted.account,
}));

import { HoldingsEditor } from '@/components/portfolio/HoldingsEditor';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { handOver } from '@/lib/hand-over';
import type { DashboardData } from '@/types/scanner';

const solo = { mode: 'solo', generatedFrom: 'demo', portfolio: [] } as unknown as DashboardData;
const tour = { mode: 'demo', generatedFrom: 'demo', portfolio: [] } as unknown as DashboardData;
const account = (portfolio: unknown[]) => ({ mode: 'supabase', generatedFrom: 'supabase', portfolio }) as unknown as DashboardData;

/** What Production serves on Look around. */
const visitor = { mode: 'supabase', generatedFrom: 'supabase', portfolio: [], lookAround: true } as unknown as DashboardData;

let calls: { url: string; method: string; body: Record<string, unknown> }[];
const reply = (body: unknown) =>
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    // Reading a file looks its shares up for splits; `calls` holds what would change the book.
    if (url === '/api/holdings/actions') return { ok: true, json: async () => ({ actions: {} }) };
    calls.push({ url, method: String(init.method), body: JSON.parse(String(init.body)) });
    return { json: async () => body };
  });

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => {
  const store = new Map<string, string>();
  Object.defineProperty(window, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, String(value)),
      removeItem: (key: string) => void store.delete(key),
    },
  });
  calls = [];
  hoisted.account = true;
  reply({ ok: false, demo: true });
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = 'lyra_demo=; max-age=0';
});

describe('HoldingsEditor', () => {
  it('adds a holding in Solo without a request', async () => {
    hoisted.account = false;
    render(<HoldingsEditor data={solo} />);
    press('Add holding');
    type(/ticker/i, 'zzz');
    type(/quantity/i, '2');
    type(/average buy price/i, '3');
    press('Add holding');
    await waitFor(() => expect(loadLocalHoldings()).toHaveLength(1));
    expect(calls).toEqual([]);
  });

  it('on Production, Look around lists the holdings kept on this device, and one can be removed', async () => {
    document.cookie = 'lyra_demo=1';
    saveLocalHoldings([{ symbol: 'BHP.AX', quantity: 10, averageBuyPrice: 40, purchaseDate: '2026-11-03' }]);
    render(<HoldingsEditor data={visitor} />);
    expect((await screen.findAllByText('BHP.AX')).length).toBeGreaterThan(0);
    expect(screen.queryByText(/No holdings yet/)).toBeNull();
    press('BHP.AX details');
    press('Remove BHP.AX');
    press('Remove BHP.AX');
    await waitFor(() => expect(loadLocalHoldings()).toEqual([]));
    // Nothing is asked of an account a visitor does not have.
    expect(calls).toEqual([]);
  });

  it('on Production, a visitor with nothing kept here is told so, not that the read failed', async () => {
    render(<HoldingsEditor data={visitor} />);
    expect(await screen.findByText('No holdings yet.')).toBeTruthy();
    expect(screen.queryByText('Could not read your holdings.')).toBeNull();
  });

  it('says the read failed, not that the book is empty, when the account could not be read', async () => {
    render(<HoldingsEditor data={{ ...account([]), unavailable: true } as unknown as DashboardData} />);
    expect(await screen.findByText('Could not read your holdings.')).toBeTruthy();
    expect(screen.queryByText('No holdings yet.')).toBeNull();
  });

  it('still says an account with nothing in it has no holdings yet', async () => {
    render(<HoldingsEditor data={account([])} />);
    expect(await screen.findByText('No holdings yet.')).toBeTruthy();
    expect(screen.queryByText('Could not read your holdings.')).toBeNull();
  });

  it('adds a holding on Look around without a request, where the account could only say sign in', async () => {
    document.cookie = 'lyra_demo=1';
    reply({ ok: false, error: 'Sign in to save your portfolio.' });
    render(<HoldingsEditor data={tour} />);
    press('Add holding');
    type(/ticker/i, 'zzz');
    type(/quantity/i, '2');
    type(/average buy price/i, '3');
    press('Add holding');
    await waitFor(() => expect(loadLocalHoldings()).toEqual([expect.objectContaining({ symbol: 'ZZZ', quantity: 2, averageBuyPrice: 3 })]));
    expect(calls).toEqual([]);
    expect(screen.queryByText(/sign in to save/i)).toBeNull();
  });

  it('on Production, a visitor can add a holding without its cost, and an account is still asked for the price', async () => {
    document.cookie = 'lyra_demo=1';
    reply({ ok: false, error: 'Sign in to save your portfolio.' });
    const page = render(<HoldingsEditor data={visitor} />);
    press('Add holding');
    type(/ticker/i, 'zzz');
    type(/quantity/i, '2');
    fireEvent.click(screen.getByRole('checkbox', { name: /know my cost/i }));
    press('Add holding');
    // The device keeps "no cost saved" as 0, never a made-up price.
    await waitFor(() => expect(loadLocalHoldings()).toEqual([expect.objectContaining({ symbol: 'ZZZ', quantity: 2, averageBuyPrice: 0 })]));
    expect(calls).toEqual([]);
    page.unmount();

    document.cookie = 'lyra_demo=; max-age=0';
    render(<HoldingsEditor data={account([])} />);
    press('Add holding');
    expect(screen.queryByRole('checkbox', { name: /know my cost/i })).toBeNull();
  });

  it('accepts grouped quantities on the compact add screen', async () => {
    render(<HoldingsEditor data={solo} />);
    press('Add holding');
    type(/ticker/i, 'zzz');
    type(/quantity/i, '1,000');
    type(/average buy price/i, '12.5');
    press('Add holding');
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Saved ZZZ.'));
    expect(loadLocalHoldings()).toEqual([{ symbol: 'ZZZ', quantity: 1000, averageBuyPrice: 12.5 }]);
  });

  it('changes a holding and keeps its note and fee', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100, brokerageFee: 5, notes: 'long hold' }]);
    render(<HoldingsEditor data={solo} />);
    press('NVDA details');
    press('Edit NVDA');
    type(/quantity/i, '12');
    press('Save');
    await waitFor(() => expect(loadLocalHoldings()[0].quantity).toBe(12));
    expect(loadLocalHoldings()[0]).toMatchObject({ brokerageFee: 5, notes: 'long hold' });
    expect(calls).toEqual([]);
  });

  it('opens a holding with no cost empty and saves it back without one', async () => {
    reply({ ok: true });
    render(<HoldingsEditor data={account([{ id: 'a1', symbol: 'NVDA', quantity: 10, averagePrice: null }])} />);
    press('NVDA details');
    press('Edit NVDA');
    expect((screen.getByLabelText(/average buy price/i) as HTMLInputElement).value).toBe('');
    expect(screen.getByText('10 NVDA, no cost saved')).toBeTruthy();
    press('Save');
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.body).toMatchObject({ ifHeld: 'replace', holdings: [{ symbol: 'NVDA', averageBuyPrice: null }] });
  });

  it('removes only after a second tap', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100 }]);
    render(<HoldingsEditor data={solo} />);
    press('NVDA details');
    press('Remove NVDA');
    expect(loadLocalHoldings()).toHaveLength(1);
    press('Remove NVDA');
    await waitFor(() => expect(loadLocalHoldings()).toEqual([]));
  });

  it('changes an account holding through the replace path', async () => {
    reply({ ok: true });
    render(<HoldingsEditor data={account([{ id: 'a1', symbol: 'AMD', quantity: 3, averagePrice: 90, brokerageFee: 2 }])} />);
    press('AMD details');
    press('Edit AMD');
    press('Save');
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({
      url: '/api/portfolio/import',
      body: { ifHeld: 'replace', holdings: [{ symbol: 'AMD', quantity: 3, averageBuyPrice: 90, brokerageFee: 2 }] },
    });
  });

  it('does not offer to change a name bought more than once', () => {
    const lot = { symbol: 'AMD', quantity: 3, averagePrice: 90 };
    render(<HoldingsEditor data={account([{ ...lot, id: 'a1' }, { ...lot, id: 'a2' }])} />);
    const lots = screen.getAllByRole('button', { name: /AMD details/ });
    expect(lots).toHaveLength(2);
    fireEvent.click(lots[0]);
    expect(screen.queryByRole('button', { name: 'Edit AMD' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove AMD' })).toBeTruthy();
  });

  it('writes the day a holding was bought in words, on the opened row and in the name of each of several buys', () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100, purchaseDate: '2025-03-10' }]);
    const { container, unmount } = render(<HoldingsEditor data={solo} />);
    press('NVDA details');
    expect(screen.getByText('Bought 10 Mar 2025')).toBeTruthy();
    expect(container.textContent).not.toContain('2025-03-10');
    // The edit form's date box still gets the day in the form it needs.
    press('Edit NVDA');
    press('More');
    expect((screen.getByLabelText('Purchase date') as HTMLInputElement).value).toBe('2025-03-10');
    unmount();
    // An account row can carry a time after the day.
    const lot = (id: string, purchaseDate: string) => ({ id, symbol: 'AMD', quantity: 5, averagePrice: 90, purchaseDate });
    render(<HoldingsEditor data={account([lot('a', '2025-03-10T00:00:00+00:00'), lot('b', '2026-01-02')])} />);
    expect(screen.getByRole('button', { name: 'AMD details, 5 shares on 10 Mar 2025' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'AMD details, 5 shares on 2 Jan 2026' })).toBeTruthy();
  });

  it('keeps invalid quantities and costs editable, then records an unknown cost without fees', async () => {
    hoisted.account = false;
    render(<HoldingsEditor data={solo} />);
    press('Add holding');
    type(/ticker/i, 'ASX:BHP');
    type(/average buy price/i, '40');
    for (const value of ['0', '-2', '1,2', '2e', '1e4']) {
      type(/quantity/i, value);
      press('Add holding');
      expect(loadLocalHoldings()).toEqual([]);
    }
    type(/quantity/i, '2.5');
    press('More');
    type(/brokerage/i, '6');
    type(/notes/i, 'Initial holding');
    fireEvent.click(screen.getByRole('checkbox', { name: /know my cost/i }));
    expect(screen.getByLabelText(/brokerage/i).matches(':disabled')).toBe(true);
    press('Add holding');
    await screen.findByText('Saved BHP.AX.');
    expect(loadLocalHoldings()).toEqual([{ symbol: 'BHP.AX', quantity: 2.5, averageBuyPrice: 0, notes: 'Initial holding' }]);
    press('Add holding');
    type(/ticker/i, 'BHP.ASX');
    expect(screen.getByText(/already in your holdings/i)).toBeTruthy();
    expect(calls).toEqual([]);
  });

  it('brings a reviewed broker holding into the list and exposes its existing row actions', async () => {
    hoisted.account = false;
    render(<HoldingsEditor data={solo} />);
    press('Import from a broker');
    fireEvent.change(screen.getByLabelText(/choose a file/i), {
      target: { files: [{ name: 'lots.csv', size: 52, text: async () => 'Symbol,Quantity,Price,Fees\nNVDA,2,55,4' }] },
    });
    // The file does not say which market NVDA is on, so Lyra asks before it saves.
    fireEvent.click(await screen.findByRole('button', { name: 'US' }));
    press('Save 1 name');
    await screen.findByText('Saved 1 name.');
    press('View holdings');
    press('NVDA details');
    expect(screen.getByText('Fees US$4.00')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Edit NVDA' })).toBeTruthy();
    expect(calls).toEqual([]);
  });
});

describe('the link from an unclear share split', () => {
  afterEach(() => window.sessionStorage.clear());

  it('opens that holding with the purchase date box showing, and saving the date keeps the rest', async () => {
    hoisted.account = false;
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 5, averageBuyPrice: 100 }, { symbol: 'AAPL', quantity: 12, averageBuyPrice: 232 }]);
    handOver('purchase-date', 'AAPL');
    render(<HoldingsEditor data={solo} />);
    const date = await screen.findByLabelText('Purchase date');
    expect(screen.getByRole('button', { name: 'Less' }).getAttribute('aria-expanded')).toBe('true');
    expect((screen.getByLabelText(/quantity/i) as HTMLInputElement).value).toBe('12');
    fireEvent.change(date, { target: { value: '2019-03-01' } });
    press(/^Save/);
    await waitFor(() => expect(loadLocalHoldings().find((h) => h.symbol === 'AAPL')?.purchaseDate).toBe('2019-03-01'));
    expect(loadLocalHoldings().find((h) => h.symbol === 'AAPL')).toMatchObject({ quantity: 12, averageBuyPrice: 232 });
  });

  it('stays on the list when the holding already has a date, or is not held', async () => {
    hoisted.account = false;
    saveLocalHoldings([{ symbol: 'AAPL', quantity: 12, averageBuyPrice: 232, purchaseDate: '2019-03-01' }]);
    handOver('purchase-date', 'AAPL');
    render(<HoldingsEditor data={solo} />);
    await screen.findByRole('button', { name: 'Add holding' });
    expect(screen.queryByLabelText('Purchase date')).toBeNull();
  });

  it('opens no form for a name bought more than once, so no save can replace its other purchases', async () => {
    // Signed in, a name's lots are separate rows and one row's form saves in place of all of them.
    const lot = (id: string, quantity: number) => ({ id, symbol: 'AAPL', quantity, averagePrice: 232, brokerageFee: 0, purchaseDate: null, notes: null });
    handOver('purchase-date', 'AAPL');
    render(<HoldingsEditor data={account([lot('a', 12), lot('b', 5)])} />);
    await screen.findByRole('button', { name: 'Add holding' });
    expect(screen.queryByLabelText('Purchase date')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Save/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Edit AAPL' })).toBeNull();
    expect(screen.getAllByText('Bought more than once')).toHaveLength(2);
    expect(calls).toEqual([]);
  });
});
