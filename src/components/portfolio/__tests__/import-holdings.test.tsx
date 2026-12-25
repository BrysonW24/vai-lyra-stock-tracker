// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const refresh = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
const hoisted = vi.hoisted(() => ({ account: true, actions: {} as Record<string, unknown> }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/supabase/client')>()),
  isSupabaseConfigured: () => hoisted.account,
}));

import { ImportHoldings } from '@/components/portfolio/ImportHoldings';
import { loadLocalHoldings, saveLocalHoldings } from '@/lib/local-portfolio';
import { xlsxFile } from '@/lib/portfolio-import/__tests__/xlsx-file';

const FILE = [
  'Date,Reference,Type,Code,Quantity,Unit Price,Brokerage',
  '03/02/2026,N1,B,CBA,10,100,10',
  '05/03/2026,N2,B,CBA,10,120,10',
  '06/03/2026,N3,B,BHP,4,45,10',
  '07/03/2026,N4,S,WOW,5,30,10',
].join('\n');

let sent: { holdings: { symbol: string }[]; ifHeld: string; replace: string[] }[];
const reply = (body: unknown, status = 200) =>
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    // The look-up for share splits sends share codes and nothing else; only saves are kept in `sent`.
    if (url === '/api/holdings/actions') {
      expect(Object.keys(JSON.parse(String(init.body)))).toEqual(['symbols']);
      return { ok: true, status: 200, json: async () => ({ actions: hoisted.actions }) };
    }
    sent.push(JSON.parse(String(init.body)));
    return { ok: status < 400, status, json: async () => body };
  });

const choose = (text: string) =>
  fireEvent.change(screen.getByLabelText(/choose a file/i), {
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
  hoisted.actions = {};
  refresh.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.cookie = 'lyra_demo=; max-age=0';
});

describe('ImportHoldings', () => {
  it('saves on the device without a request in Solo', async () => {
    hoisted.account = false;
    reply({ ok: true });
    render(<ImportHoldings held={[]} />);
    choose(FILE);
    await screen.findByText('CBA.AX');
    save();
    await waitFor(() => expect(loadLocalHoldings().map((row) => row.symbol)).toContain('CBA.AX'));
    expect(sent).toEqual([]);
  });

  it('shows what was read and what was left out before saving anything', async () => {
    reply({ ok: true, added: 3, held: [], failed: [] });
    render(<ImportHoldings held={[]} />);
    choose(FILE);
    expect(await screen.findByText('CBA.AX')).toBeTruthy();
    expect(screen.getByText('BHP.AX')).toBeTruthy();
    expect(screen.getByText(/sells more WOW\.AX than it shows bought/i)).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('saves only the names left ticked', async () => {
    reply({ ok: true, added: 2, held: [], failed: [] });
    render(<ImportHoldings held={[]} />);
    choose(FILE);
    fireEvent.click(await screen.findByRole('checkbox', { name: /BHP\.AX/ }));
    save();
    // The file also sells WOW.AX with no purchase. That sale is now offered and sent (#2164), so the count is of
    // holdings, and an answer that says nothing of the sale did not save it.
    await screen.findByText('Saved 1 holding.');
    expect(screen.getByText('Your sales of WOW.AX could not be saved.')).toBeTruthy();
    expect(screen.getByText('Your holdings were.')).toBeTruthy();
    expect(sent[0].holdings.map((row) => row.symbol)).toEqual(['CBA.AX', 'CBA.AX']);
    expect((sent[0] as { sales?: { symbol: string }[] }).sales?.map((sale) => sale.symbol)).toEqual(['WOW.AX']);
    expect(sent[0].ifHeld).toBe('skip');
    expect(refresh).toHaveBeenCalled();
  });

  it('asks share by share before replacing, with both quantities', async () => {
    reply({ ok: true, added: 1, held: ['CBA.AX', 'BHP.AX'], failed: [], checkLevels: ['CBA.AX'] });
    render(<ImportHoldings held={[{ symbol: 'CBA.AX', quantity: 25 }, { symbol: 'CBA.AX', quantity: 5 }, { symbol: 'BHP.AX', quantity: 1 }]} />);
    choose(FILE);
    const replace = await screen.findByRole('checkbox', { name: /replace your CBA\.AX/i });
    expect(screen.getByText('You have 30 now and the file shows 20')).toBeTruthy();
    expect(screen.getByText(/shows fewer/)).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: /replace your BHP\.AX/i })).toBeTruthy();
    fireEvent.click(replace);
    save();
    await screen.findByText(/already held: BHP\.AX\./i);
    expect(sent[0]).toMatchObject({ ifHeld: 'skip', replace: ['CBA.AX'] });
    expect(screen.getByText(/lots of CBA\.AX had different targets or stops/)).toBeTruthy();
  });

  it('says a failed save did not happen', async () => {
    reply({ ok: false, error: 'Sign in to save your portfolio.' }, 401);
    render(<ImportHoldings held={[]} />);
    choose(FILE);
    await screen.findByText('CBA.AX');
    save();
    expect((await screen.findByRole('alert')).textContent).toMatch(/sign in to save/i);
    expect(refresh).not.toHaveBeenCalled();
  });

  it('on Look around keeps the names on this device, and asks the account nothing', async () => {
    document.cookie = 'lyra_demo=1';
    reply({ ok: false, error: 'Sign in to save your portfolio.' }, 401);
    render(<ImportHoldings held={[]} />);
    choose(FILE);
    await screen.findByText('CBA.AX');
    save();
    await screen.findByText(/saved 2 names/i);
    expect(loadLocalHoldings().map((row) => row.symbol)).toEqual(['CBA.AX', 'BHP.AX']);
    expect(sent).toEqual([]);
    expect(screen.queryByText(/sign in to save/i)).toBeNull();
  });

  it('without an account keeps one holding per name on the device', async () => {
    saveLocalHoldings([{ symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 }]);
    reply({ ok: false, demo: true });
    render(<ImportHoldings held={[{ symbol: 'NVDA', quantity: 1 }]} />);
    choose(FILE);
    await screen.findByText('CBA.AX');
    save();
    // The file also sells WOW.AX with no purchase (#2164). Sales are not kept on a device, and the screen says so.
    await screen.findByText('Saved 2 holdings.');
    expect(screen.getByText('Your sales of WOW.AX could not be saved.')).toBeTruthy();
    expect(screen.getByText('Your holdings were.')).toBeTruthy();
    expect(screen.getByText(/^CBA\.AX saved with no purchase date/)).toBeTruthy();
    expect(loadLocalHoldings()).toEqual([
      { symbol: 'NVDA', quantity: 1, averageBuyPrice: 100 },
      { symbol: 'CBA.AX', quantity: 20, averageBuyPrice: 110, brokerageFee: 20 },
      { symbol: 'BHP.AX', quantity: 4, averageBuyPrice: 45, brokerageFee: 10, purchaseDate: '2026-03-06' },
    ]);
  });

  it('counts a sale after a split in new shares, and compares today\'s shares when replacing', async () => {
    hoisted.actions = { NVDA: { splits: [{ date: '2024-06-10', factor: 10, label: '10-for-1' }], closes: { '2024-01-10': 54 } } };
    reply({ ok: true, added: 1, held: ['NVDA'], failed: [] });
    render(<ImportHoldings held={[{ symbol: 'NVDA', quantity: 95 }]} />);
    choose('Trade Date,Symbol,Side,Units,Avg. Price,Currency\n2024-01-10,NVDA,Buy,10,540,USD\n2024-08-01,NVDA,Sell,5,120,USD');
    expect(await screen.findByText(/95 shares today, after a share split/)).toBeTruthy();
    expect(screen.getByText('You have 95 now and the file shows 95')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /replace your NVDA/i }));
    save();
    await screen.findByText('Saved 1 name.');
    // Saved as it was bought: every screen restates it the same way.
    expect(sent[0].holdings).toMatchObject([{ symbol: 'NVDA', quantity: 9.5, averageBuyPrice: 540, purchaseDate: '2024-01-10' }]);
  });

  it('says a file it cannot read was not read, and shows no rows', async () => {
    render(<ImportHoldings held={[]} />);
    choose('hello,world\n1,2');
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not read trades\.csv/i);
    expect(screen.queryByRole('button', { name: /^save/i })).toBeNull();
  });

  it('reads an Excel file, and names the sheet of a line it leaves out', async () => {
    const columns = ['Trade Date', 'Symbol', 'Side', 'Units', 'Avg. Price', 'Currency'];
    const data = xlsxFile({
      'Aus Equities': [columns, ['2026-02-03', 'VAS', 'Buy', 37, 100.39, 'AUD']],
      'Wall St Equities': [columns, ['2026-02-04', 'MSFT', 'Sell', 1, 400, 'USD']],
    });
    render(<ImportHoldings held={[]} />);
    fireEvent.change(screen.getByLabelText(/choose a file/i), {
      target: { files: [{ name: 'activity.xlsx', size: data.byteLength, arrayBuffer: async () => data }] },
    });
    expect(await screen.findByText('VAS.AX')).toBeTruthy();
    expect(screen.getByText('Read as a Stake file.')).toBeTruthy();
    expect(screen.getByText(/Wall St Equities, line 2: The file sells more MSFT/)).toBeTruthy();
  });

  it('reads several files as one history, and one it cannot read stops them all', async () => {
    const year = (name: string, line: string) => {
      const text = `Trade Date,Symbol,Side,Units,Avg. Price,Currency\n${line}`;
      return { name, size: text.length, text: async () => text };
    };
    const pick = (files: object[]) => fireEvent.change(screen.getByLabelText(/choose a file/i), { target: { files } });
    render(<ImportHoldings held={[]} />);
    pick([year('2025.csv', '2025-02-03,NVDA,Buy,10,100,USD'), year('2026.csv', '2026-02-03,NVDA,Sell,4,120,USD')]);
    expect(await screen.findByText('2 files')).toBeTruthy();
    expect(screen.getByText('2025.csv, 2026.csv')).toBeTruthy();
    expect(screen.getByText(/^6 at/)).toBeTruthy();
    pick([year('2025.csv', '2025-02-03,NVDA,Buy,10,100,USD'), { name: 'notes.csv', size: 9, text: async () => 'a,b\n1,2' }]);
    expect((await screen.findByRole('alert')).textContent).toMatch(/could not read notes\.csv/i);
    expect(screen.queryByText('NVDA')).toBeNull();
  });

  it('re-reads the same file with fresh selections and no replacement consent', async () => {
    reply({ ok: true, added: 1, held: ['CBA.AX'], failed: [] });
    render(<ImportHoldings held={[{ symbol: 'CBA.AX', quantity: 30 }]} />);
    choose(FILE);
    fireEvent.click(await screen.findByRole('checkbox', { name: /BHP\.AX/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /replace/i }));
    expect(screen.getByText('2 of 3 names selected')).toBeTruthy();
    choose(FILE);
    expect((await screen.findByRole('checkbox', { name: /BHP\.AX/ }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('checkbox', { name: /replace/i }) as HTMLInputElement).checked).toBe(false);
    save();
    await screen.findByText(/already held: CBA.AX/i);
    expect(sent[0].replace).toEqual([]);
    expect(sent[0].holdings).toHaveLength(3);
  });

  it('discards a late parse and a late read error after a different file is picked', async () => {
    render(<ImportHoldings held={[]} />);
    let resolve!: (text: string) => void;
    let reject!: (error: Error) => void;
    const slow = new Promise<string>((done) => { resolve = done; });
    const broken = new Promise<string>((_, fail) => { reject = fail; });
    for (const promise of [slow, broken]) {
      fireEvent.change(screen.getByLabelText(/choose a file/i), {
        target: { files: [{ name: 'earlier.csv', size: 12, text: () => promise }] },
      });
    }
    choose(FILE);
    await screen.findByText('CBA.AX');
    await act(async () => {
      resolve('Symbol,Quantity,Price\nNVDA,2,5');
      reject(new Error('lost connection'));
    });
    expect(screen.queryByText('NVDA')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('3 of 3 names selected')).toBeTruthy();
    expect(sent).toEqual([]);
  });

  it('shows omitted rows and the exact failure before returning to the updated book', async () => {
    const view = vi.fn();
    reply({ ok: false, added: 2, held: [], failed: [{ symbol: 'BHP.AX', reason: 'Check the listing.' }] });
    render(<ImportHoldings held={[]} onView={view} />);
    choose(FILE);
    await screen.findByText('CBA.AX');
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(screen.getByText('0 of 3 names selected')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
    save();
    // The file also sells WOW.AX with no purchase. That sale is now offered and sent (#2164), so the count is of
    // holdings, and an answer that says nothing of the sale did not save it.
    await screen.findByText('Saved 1 holding.');
    expect(screen.getByText('Your sales of WOW.AX could not be saved.')).toBeTruthy();
    // One holding was not saved either, so the screen does not say the holdings were.
    expect(screen.queryByText('Your holdings were.')).toBeNull();
    expect(screen.getByText(/BHP.AX was not saved. Check the listing./)).toBeTruthy();
    expect(view).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'View holdings' }));
    expect(view).toHaveBeenCalledOnce();
  });
});
