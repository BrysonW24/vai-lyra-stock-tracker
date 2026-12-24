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
const open = async (answer: unknown) => {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/holdings/actions') return { ok: true, status: 200, json: async () => ({ actions: Object.fromEntries(['ZZA', 'ZZB', 'ZZC', 'ZZD'].map((code) => [`${code}.AX`, { splits: [], closes: {}, dividends: [] }])) }) };
    body = String(init.body);
    sent = JSON.parse(body);
    return { ok: true, status: 200, json: async () => answer };
  });
  render(<ImportHoldings held={[]} />);
  fireEvent.change(screen.getByLabelText(/choose a file/i), { target: { files: [{ name: 'trades.csv', size: FILE.length, text: async () => FILE }] } });
  await screen.findByText('ZZA.AX');
};
const save = async () => {
  fireEvent.click(screen.getByRole('button', { name: /^save/i }));
  return (await screen.findByText(/^Saved \d+ names?\.$/)).closest('[role="status"]')!.textContent;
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

it('sends the sales of ticked names only: none of one unticked, left out, or sold out of', async () => {
  await open({ ...ok, sales: { added: 1, already: 0, lost: [] } });
  fireEvent.click(screen.getByRole('checkbox', { name: /ZZB\.AX/ }));
  const said = await save();
  expect(sent.holdings!.map(({ symbol }) => symbol)).toEqual(['ZZA.AX']);
  expect(sent.sales!.map(({ symbol, cost }) => [symbol, cost])).toEqual([['ZZA.AX', 404]]);
  expect(body).not.toMatch(/ZZB|ZZC|ZZD/);
  expect(said).toContain('Saved 1 sale from the file.');
  expect(said).toContain('The file sells more ZZD.AX than it shows bought, so those sales were not saved.');
  // Sold out of, so there was no row to tick: named, never dropped in silence. The unticked one was the reader's choice.
  expect(said).toContain('Your sales of ZZC.AX could not be saved.');
  expect(said).not.toContain('ZZB.AX');
});

it('says a file read before is counted once', async () => {
  await open({ ...ok, sales: { added: 0, already: 1, lost: [] } });
  expect(await save()).toContain('1 sale was already saved, so it is counted once.');
});

it.each([['the answer names them', { sales: { added: 0, already: 0, lost: ['ZZA.AX', 'ZZB.AX'] } }], ['the answer says nothing of them', {}]])(
  'says the sales could not be saved and the holdings were, when %s',
  async (_when, answer) => {
    await open({ ...ok, ...answer });
    const said = await save();
    expect(said).toContain('Saved 2 names.');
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
