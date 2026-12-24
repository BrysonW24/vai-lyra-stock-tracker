// @vitest-environment jsdom
/** The import screen sends what was sold along with the ticked rows, and says plainly what became of it. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/supabase/client')>()), isSupabaseConfigured: () => true }));

import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { ImportHoldings } from '@/components/portfolio/ImportHoldings';

// Two held with a sale each, one sold out of, one sold with no purchase shown.
const FILE = [
  'Date,Reference,Type,Code,Quantity,Unit Price,Brokerage',
  '03/02/2025,N1,B,ZZA.AX,10,100,10', '04/05/2026,N2,S,ZZA.AX,-4,150,10',
  '03/02/2025,N3,B,ZZB.AX,10,100,10', '04/05/2026,N4,S,ZZB.AX,-4,150,10',
  '03/02/2025,N5,B,ZZC.AX,10,100,10', '04/05/2026,N6,S,ZZC.AX,-10,150,10',
  '04/05/2026,N7,S,ZZD.AX,-10,150,10',
].join('\n');

let sent: { holdings?: { symbol: string }[]; sales?: { symbol: string; cost: number | null }[] };
let body: string;
const open = async (answer: unknown, file = FILE, first = 'ZZA.AX') => {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/holdings/actions') return { ok: true, status: 200, json: async () => ({ actions: Object.fromEntries(['ZZA', 'ZZB', 'ZZC', 'ZZD'].map((code) => [`${code}.AX`, { splits: [], closes: {}, dividends: [] }])) }) };
    body = String(init.body);
    sent = JSON.parse(body);
    return { ok: true, status: 200, json: async () => answer };
  });
  render(<ImportHoldings held={[]} />);
  fireEvent.change(screen.getByLabelText(/choose a file/i), { target: { files: [{ name: 'trades.csv', size: file.length, text: async () => file }] } });
  await screen.findByText(first);
};
const save = async () => {
  fireEvent.click(screen.getByRole('button', { name: /^save/i }));
  return (await screen.findByText(/^Saved \d+ (name|holding)s?\.$/)).closest('[role="status"]')!.textContent;
};
const ok = { ok: true, held: [], failed: [], checkLevels: [] };

beforeEach(() => {
  installMemoryStorage();
  sent = {};
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('sends the sales of ticked names only: none of one unticked or left out', async () => {
  await open({ ...ok, sales: { added: 1, already: 0, lost: [] } });
  fireEvent.click(screen.getByRole('checkbox', { name: /ZZC\.AX/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /ZZB\.AX/ }));
  const said = await save();
  expect(sent.holdings!.map(({ symbol }) => symbol)).toEqual(['ZZA.AX']);
  expect(sent.sales!.map(({ symbol, cost }) => [symbol, cost])).toEqual([['ZZA.AX', 404]]);
  expect(body).not.toMatch(/ZZB|ZZC|ZZD/);
  expect(said).toContain('Saved 1 sale from the file.');
  expect(said).toContain('The file sells more ZZD.AX than it shows bought, so those sales were not saved.');
  // Unticking was the reader's own choice, so it is not called a failure.
  expect(said).not.toMatch(/ZZB|ZZC|could not be saved/);
});

it('says a file read before is counted once', async () => {
  await open({ ...ok, sales: { added: 0, already: 1, lost: [] } });
  expect(await save()).toContain('1 sale was already saved, so it is counted once.');
});

it.each([['the answer names them', { sales: { added: 0, already: 0, lost: ['ZZA.AX', 'ZZB.AX', 'ZZC.AX'] } }], ['the answer says nothing of them', {}]])(
  'says the sales could not be saved and the holdings were, when %s',
  async (_when, answer) => {
    await open({ ...ok, ...answer });
    const said = await save();
    // Three names were ticked and one of them was all sold, so two holdings is every one.
    expect(said).toContain('Saved 2 holdings.');
    expect(said).toContain('Your sales of ZZA.AX, ZZB.AX, ZZC.AX could not be saved.Your holdings were.');
  },
);

it.each([['one was already held', { held: ['ZZA.AX'] }], ['one failed', { ok: false, failed: [{ symbol: 'ZZA.AX', reason: 'No.' }] }]])('does not say the holdings were saved when %s', async (_when, answer) => {
  await open({ ...ok, ...answer });
  const said = await save();
  expect(said).toContain('could not be saved.');
  expect(said).not.toContain('Your holdings were');
});

it('says before Save exactly what is sent, and nothing about the return', async () => {
  await open(ok);
  expect(screen.getByText('When you press Save in an account, the names you tick are sent, with their sales in this file.')).toBeTruthy();
  expect(await save()).not.toMatch(/return/i);
});

it('says without an account that sales are saved only in one', async () => {
  await open({ demo: true, ok: true });
  const said = await save();
  expect(said).toContain('Sales are saved only in an account.');
  expect(said).not.toMatch(/from the file|could not be saved|already saved/);
});

const ALL_SOLD = ['Date,Reference,Type,Code,Quantity,Unit Price,Brokerage', '03/02/2025,N5,B,ZZC.AX,10,100,10', '04/05/2026,N6,S,ZZC.AX,-4,150,10', '05/05/2026,N8,S,ZZC.AX,-6,155.5,0'].join('\n');

it('offers a share the file shows all sold beside the held ones, ticked, with what was sold', async () => {
  await open({ ...ok, sales: { added: 3, already: 0, lost: [] } });
  expect(screen.getByText('3 of 3 names selected')).toBeTruthy();
  const row = screen.getByRole('checkbox', { name: /ZZC\.AX/ }).closest('li')!;
  expect(row.textContent).toBe('ZZC.AXAll sold10 sold at AUD 150.002026-05-04 · Brokerage 10.00');
  await save();
  expect(sent.holdings!.map(({ symbol }) => symbol)).toEqual(['ZZA.AX', 'ZZB.AX']);
  expect(sent.sales!.map(({ symbol }) => symbol).sort()).toEqual(['ZZA.AX', 'ZZB.AX', 'ZZC.AX']);
});

it('saves a file where every share was sold, and claims no holding', async () => {
  await open({ ...ok, sales: { added: 2, already: 0, lost: [] } }, ALL_SOLD, 'ZZC.AX');
  fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
  expect(screen.getByText('Tick at least one name above to save it.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Select all' }));
  fireEvent.click(screen.getByRole('button', { name: 'Save 1 name' }));
  const said = (await screen.findByText('Saved 2 sales from the file.')).closest('[role="status"]')!.textContent;
  expect(sent).toMatchObject({ holdings: [], sales: [{ symbol: 'ZZC.AX', quantity: 4 }, { symbol: 'ZZC.AX', quantity: 6 }] });
  expect(said).toBe('Saved 2 sales from the file.');
});

it('does not say the holdings were saved when there were none and the sales failed', async () => {
  await open({ ...ok, sales: { added: 0, already: 0, lost: ['ZZC.AX'] } }, ALL_SOLD, 'ZZC.AX');
  fireEvent.click(screen.getByRole('button', { name: 'Save 1 name' }));
  expect((await screen.findByText('Your sales of ZZC.AX could not be saved.')).closest('[role="status"]')!.textContent).toBe('Your sales of ZZC.AX could not be saved.');
});

it('asks which market a sold share is on before its sales can be saved', async () => {
  const file = ['Symbol,Trade Date,Side,Quantity,Price', 'ZZC,2025-02-03,Buy,10,100', 'ZZC,2026-05-04,Sell,10,150'].join('\n');
  await open(ok, file, 'Which market are these codes on?');
  expect(screen.queryByText('Nothing in this file can be saved.')).toBeNull();
  expect(screen.queryByRole('checkbox', { name: /ZZC/ })).toBeNull();
});

it('says on a tour, where there is no account, why a file of sales cannot be saved', async () => {
  document.cookie = 'lyra_demo=1';
  try {
    await open(ok, ALL_SOLD, 'Nothing in this file can be saved.');
    expect(screen.getByText('Sales are saved only in an account.')).toBeTruthy();
  } finally {
    document.cookie = 'lyra_demo=; max-age=0';
  }
});
