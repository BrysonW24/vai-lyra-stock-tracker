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

import { ImportHoldings } from '@/components/portfolio/ImportHoldings';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';

const FILE = [
  'Date,Reference,Type,Code,Quantity,Unit Price,Brokerage',
  '03/02/2026,N1,B,CBA,10,100,10',
  '05/03/2026,N2,B,CBA,10,120,10',
  '06/03/2026,N3,B,BHP,4,45,10',
  '07/03/2026,N4,S,WOW,5,30,10',
].join('\n');

let sent: { holdings: { symbol: string }[]; ifHeld: string }[];
const reply = (body: unknown, status = 200) =>
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return { ok: status < 400, status, json: async () => body };
  });

const choose = (text: string) =>
  fireEvent.change(screen.getByLabelText(/choose csv file/i), {
    target: { files: [{ name: 'trades.csv', size: text.length, text: async () => text }] },
  });
const save = () => fireEvent.click(screen.getByRole('button', { name: /^save/i }));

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
  sent = [];
  hoisted.account = true;
  refresh.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ImportHoldings', () => {
  it('saves on the device without a request in Solo', async () => {
    hoisted.account = false;
    reply({ ok: true });
    render(<ImportHoldings heldSymbols={[]} />);
    choose(FILE);
    await screen.findByText('CBA.AX');
    save();
    await waitFor(() => expect(loadLocalHoldings().map((row) => row.symbol)).toContain('CBA.AX'));
    expect(sent).toEqual([]);
  });

  it('shows what was read and what was left out before saving anything', async () => {
    reply({ ok: true, added: 3, held: [], failed: [] });
    render(<ImportHoldings heldSymbols={[]} />);
    choose(FILE);
    expect(await screen.findByText('CBA.AX')).toBeTruthy();
    expect(screen.getByText('BHP.AX')).toBeTruthy();
    expect(screen.getByText(/sells more WOW\.AX than it shows bought/i)).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('saves only the names left ticked', async () => {
    reply({ ok: true, added: 2, held: [], failed: [] });
    render(<ImportHoldings heldSymbols={[]} />);
    choose(FILE);
    fireEvent.click(await screen.findByRole('checkbox', { name: /BHP\.AX/ }));
    save();
    await screen.findByText(/saved 1 name/i);
    expect(sent[0].holdings.map((row) => row.symbol)).toEqual(['CBA.AX', 'CBA.AX']);
    expect(sent[0].ifHeld).toBe('skip');
    expect(refresh).toHaveBeenCalled();
  });

  it('asks before replacing a name already held', async () => {
    reply({ ok: true, added: 1, held: ['CBA.AX'], failed: [] });
    render(<ImportHoldings heldSymbols={['CBA.AX']} />);
    choose(FILE);
    fireEvent.click(await screen.findByRole('checkbox', { name: /replace/i }));
    save();
    await waitFor(() => expect(sent[0]?.ifHeld).toBe('replace'));
  });

  it('says a failed save did not happen', async () => {
    reply({ ok: false, error: 'Sign in to save your portfolio.' }, 401);
    render(<ImportHoldings heldSymbols={[]} />);
    choose(FILE);
    await screen.findByText('CBA.AX');
    save();
    expect((await screen.findByRole('alert')).textContent).toMatch(/sign in to save/i);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('without an account keeps one holding per name on the device', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }]);
    reply({ ok: false, demo: true });
    render(<ImportHoldings heldSymbols={['NVDA']} />);
    choose(FILE);
    await screen.findByText('CBA.AX');
    save();
    await screen.findByText(/saved 2 names/i);
    expect(loadLocalHoldings()).toEqual([
      { symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 },
      { symbol: 'CBA.AX', quantity: 20, averageBuyPrice: 110, brokerageFee: 20 },
      { symbol: 'BHP.AX', quantity: 4, averageBuyPrice: 45, brokerageFee: 10, purchaseDate: '2026-03-06' },
    ]);
  });

  it('says a file it cannot read was not read, and shows no rows', async () => {
    render(<ImportHoldings heldSymbols={[]} />);
    choose('hello,world\n1,2');
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not read trades\.csv/i);
    expect(screen.queryByRole('button', { name: /^save/i })).toBeNull();
  });
});
