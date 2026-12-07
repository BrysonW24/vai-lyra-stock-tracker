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
import type { DashboardData } from '@/types/scanner';

const solo = { mode: 'solo', generatedFrom: 'demo', portfolio: [] } as unknown as DashboardData;
const account = (portfolio: unknown[]) => ({ mode: 'supabase', generatedFrom: 'supabase', portfolio }) as unknown as DashboardData;

let calls: { url: string; method: string; body: Record<string, unknown> }[];
const reply = (body: unknown) =>
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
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
});

describe('HoldingsEditor', () => {
  it('adds a holding in Solo without a request', async () => {
    hoisted.account = false;
    render(<HoldingsEditor data={solo} />);
    press('Add a holding');
    type(/which share/i, 'zzz');
    press('Next');
    type(/how many/i, '2');
    press('Next');
    type(/average price/i, '3');
    press('Next');
    press('Save');
    await waitFor(() => expect(loadLocalHoldings()).toHaveLength(1));
    expect(calls).toEqual([]);
  });

  it('adds a holding one question at a time', async () => {
    render(<HoldingsEditor data={solo} />);
    press('Add a holding');
    type(/which share/i, 'zzz');
    press('Next');
    type(/how many/i, '1,000');
    press('Next');
    type(/average price/i, '12.5');
    press('Next');
    press('Save');
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Saved ZZZ.'));
    expect(loadLocalHoldings()).toEqual([{ symbol: 'ZZZ', quantity: 1000, averageBuyPrice: 12.5 }]);
  });

  it('changes a holding and keeps its note and fee', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100, brokerageFee: 5, notes: 'long hold' }]);
    render(<HoldingsEditor data={solo} />);
    press('Change NVDA');
    type(/how many/i, '12');
    press('Next');
    press('Next');
    press('Save');
    await waitFor(() => expect(loadLocalHoldings()[0].quantity).toBe(12));
    expect(loadLocalHoldings()[0]).toMatchObject({ brokerageFee: 5, notes: 'long hold' });
    expect(calls).toEqual([]);
  });

  it('opens a holding with no cost empty and saves it back without one', async () => {
    reply({ ok: true });
    render(<HoldingsEditor data={account([{ id: 'a1', symbol: 'NVDA', quantity: 10, averagePrice: null }])} />);
    press('Change NVDA');
    press('Next');
    expect((screen.getByLabelText(/average price/i) as HTMLInputElement).value).toBe('');
    press('Next');
    expect(screen.getByText('10 NVDA, no cost saved')).toBeTruthy();
    press('Save');
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]!.body).toMatchObject({ ifHeld: 'replace', holdings: [{ symbol: 'NVDA', averageBuyPrice: null }] });
  });

  it('removes only after a second tap', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 10, averageBuyPrice: 100 }]);
    render(<HoldingsEditor data={solo} />);
    press('Remove NVDA');
    expect(loadLocalHoldings()).toHaveLength(1);
    press('Remove NVDA');
    await waitFor(() => expect(loadLocalHoldings()).toEqual([]));
  });

  it('changes an account holding through the replace path', async () => {
    reply({ ok: true });
    render(<HoldingsEditor data={account([{ id: 'a1', symbol: 'AMD', quantity: 3, averagePrice: 90, brokerageFee: 2 }])} />);
    press('Change AMD');
    press('Next');
    press('Next');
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
    expect(screen.queryByRole('button', { name: 'Change AMD' })).toBeNull();
  });
});
