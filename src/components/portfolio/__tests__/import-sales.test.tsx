// @vitest-environment jsdom
/** The import screen sends what was sold along with the ticked rows, and says plainly what became of it. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/lib/supabase/client', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/supabase/client')>()), isSupabaseConfigured: () => true }));

import { ImportHoldings } from '@/components/portfolio/ImportHoldings';

// Two held with a sale each, one sold out of, one sold with no purchase shown.
const FILE = [
  'Date,Reference,Type,Code,Quantity,Unit Price,Brokerage',
  '03/02/2025,N1,B,ZZA.AX,10,100,10', '04/05/2026,N2,S,ZZA.AX,-4,150,10',
  '03/02/2025,N3,B,ZZB.AX,10,100,10', '04/05/2026,N4,S,ZZB.AX,-4,150,10',
  '03/02/2025,N5,B,ZZC.AX,10,100,10', '04/05/2026,N6,S,ZZC.AX,-10,150,10',
  '04/05/2026,N7,S,ZZD.AX,-10,150,10',
].join('\n');

let sent: { sales?: { symbol: string; cost: number | null }[] };
const open = async (answer: unknown) => {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/holdings/actions') return { ok: true, status: 200, json: async () => ({ actions: Object.fromEntries(['ZZA', 'ZZB', 'ZZC', 'ZZD'].map((code) => [`${code}.AX`, { splits: [], closes: {}, dividends: [] }])) }) };
    sent = JSON.parse(String(init.body));
    return { ok: true, status: 200, json: async () => answer };
  });
  render(<ImportHoldings held={[]} />);
  fireEvent.change(screen.getByLabelText(/choose a file/i), { target: { files: [{ name: 'trades.csv', size: FILE.length, text: async () => FILE }] } });
  await screen.findByText('ZZA.AX');
};
const save = async () => {
  fireEvent.click(screen.getByRole('button', { name: /^save/i }));
  return (await screen.findByText(/^Saved/)).closest('[role="status"]')!.textContent;
};
const ok = { ok: true, held: [], failed: [], checkLevels: [] };

beforeEach(() => {
  sent = {};
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('sends the sales of ticked shares and of shares sold out of, and not of one left unticked', async () => {
  await open({ ...ok, sales: { added: 2, already: 0, lost: [] } });
  fireEvent.click(screen.getByRole('checkbox', { name: /ZZB\.AX/ }));
  const said = await save();
  expect(sent.sales!.map(({ symbol, cost }) => [symbol, cost])).toEqual([['ZZA.AX', 404], ['ZZC.AX', 1010]]);
  expect(said).toContain('Kept 2 sales from the file.');
  expect(said).toContain('The file sells more ZZD.AX than it shows bought, so those sales are not kept from it.');
  expect(said).not.toContain('could not be kept');
});

it('says a file read before is counted once', async () => {
  await open({ ...ok, sales: { added: 0, already: 1, lost: [] } });
  expect(await save()).toContain('1 sale was already kept, so counted once.');
});

it.each([['the answer names them', { sales: { added: 0, already: 0, lost: ['ZZA.AX', 'ZZB.AX', 'ZZC.AX'] } }], ['the answer says nothing of them', {}]])(
  'says the holdings are saved and the sales were not kept when %s',
  async (_when, answer) => {
    await open({ ...ok, ...answer });
    const said = await save();
    expect(said).toContain('Saved 2 names.');
    expect(said).toContain('Your sales of ZZA.AX, ZZB.AX, ZZC.AX could not be kept, which does not change your holdings.');
  },
);

it('tells the reader before Save that sales are sent too', async () => {
  await open(ok);
  expect(screen.getByText('Your sales in the file are sent with them.')).toBeTruthy();
});
