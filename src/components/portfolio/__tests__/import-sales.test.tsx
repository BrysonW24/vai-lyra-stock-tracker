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
const open = async (answer: unknown, file = FILE, first = 'ZZA.AX', held: { symbol: string; quantity: number; averageBuyPrice: number }[] = []) => {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url === '/api/holdings/actions') return { ok: true, status: 200, json: async () => ({ actions: Object.fromEntries(['ZZA', 'ZZB', 'ZZC', 'ZZD'].map((code) => [`${code}.AX`, { splits: [], closes: {}, dividends: [] }])) }) };
    body = String(init.body);
    sent = JSON.parse(body);
    return { ok: true, status: 200, json: async () => answer };
  });
  render(<ImportHoldings held={held} onView={() => {}} />);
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
  await open({ ...ok, sales: { added: 2, already: 0, noPurchase: ['ZZD.AX'], lost: [] } });
  fireEvent.click(screen.getByRole('checkbox', { name: /ZZC\.AX/ }));
  fireEvent.click(screen.getByRole('checkbox', { name: /ZZB\.AX/ }));
  const said = await save();
  expect(sent.holdings!.map(({ symbol }) => symbol)).toEqual(['ZZA.AX']);
  // ZZD.AX has no purchase in the file: its sale goes whole, with no purchase day and no cost.
  expect(sent.sales!.map(({ symbol, cost }) => [symbol, cost])).toEqual([['ZZA.AX', 404], ['ZZD.AX', null]]);
  expect(sent.sales![1]).toMatchObject({ quantity: 10, boughtOn: null, soldOn: '2026-05-04', proceeds: 1490, piece: 1 });
  expect(body).not.toMatch(/ZZB|ZZC/);
  expect(said).toContain('Saved 2 sales from the file.');
  // Three sentences on three lines.
  expect(said).toContain('The file sells more ZZD.AX than it shows bought.');
  expect(said).toContain('A sale Lyra has no purchase for is saved without one, and is in no gain or tax figure.');
  expect(said).toContain('Import the earlier files to add the purchases.');
  // Unticking was the reader's own choice, so it is not called a failure.
  expect(said).not.toMatch(/ZZB|ZZC|could not be saved/);
});

it('sends and says nothing of a sale with no purchase the reader unticked', async () => {
  await open({ ...ok, sales: { added: 3, already: 0, lost: [] } });
  fireEvent.click(screen.getByRole('checkbox', { name: /ZZD\.AX/ }));
  const said = await save();
  expect(body).not.toMatch(/ZZD/);
  expect(said).not.toMatch(/ZZD|no purchase/);
});

it('does not say a sale has no purchase when a longer file already gave it one', async () => {
  // The answer names no share as kept with no purchase: the rows saved before keep their purchases.
  await open({ ...ok, sales: { added: 0, already: 4, lost: [] } });
  expect(await save()).not.toMatch(/no purchase|sells more|Import the earlier/);
});

const STATEMENT = [
  'Statement,Header,Field Name,Field Value',
  'Statement,Data,Period,"January 1, 2025 - December 31, 2025"',
  'Open Positions,Header,DataDiscriminator,Asset Category,Currency,Symbol,Quantity,Mult,Cost Price,Cost Basis,Close Price,Value,Unrealized P/L,Code',
  'Open Positions,Data,Summary,Stocks,AUD,ZZA,6,1,100,0,0,0,0,', 'Open Positions,Data,Summary,Stocks,AUD,ZZB,1,1,100,0,0,0,0,',
  'Trades,Header,DataDiscriminator,Asset Category,Currency,Symbol,Date/Time,Quantity,T. Price,C. Price,Proceeds,Comm/Fee,Basis,Realized P/L,MTM P/L,Code',
  'Trades,Data,Order,Stocks,AUD,ZZA,"2025-05-05, 10:30:00",-4,150,0,0,-6,0,0,0,O',
].join('\n');

it('lists a share once when the file shows it held and sold with no purchase, and sends its sale with that tick', async () => {
  await open({ ...ok, sales: { added: 1, already: 0, noPurchase: ['ZZA.AX'], lost: [] } }, STATEMENT);
  expect(screen.getByText('2 of 2 names selected')).toBeTruthy();
  expect(screen.getAllByRole('checkbox', { name: /ZZA\.AX/ })).toHaveLength(1);
  const said = await save();
  expect(sent.holdings!.map(({ symbol }) => symbol).sort()).toEqual(['ZZA.AX', 'ZZB.AX']);
  expect(sent.sales).toMatchObject([{ symbol: 'ZZA.AX', quantity: 4, boughtOn: null, cost: null, piece: 1 }]);
  expect(said).toContain('The file sells more ZZA.AX than it shows bought');
});

it('sends none of that share\'s sales once the reader unticks it', async () => {
  await open({ ...ok }, STATEMENT);
  fireEvent.click(screen.getByRole('checkbox', { name: /ZZA\.AX/ }));
  await save();
  expect(sent.holdings!.map(({ symbol }) => symbol)).toEqual(['ZZB.AX']);
  expect(sent.sales).toBeUndefined();
});

it('does not say a sale with no purchase was saved when the answer says it was lost', async () => {
  await open({ ...ok, sales: { added: 3, already: 0, lost: ['ZZD.AX'] } });
  const said = await save();
  expect(said).toContain('Your sales of ZZD.AX could not be saved.');
  expect(said).not.toMatch(/sells more|saved without one/);
});

it('says a file read before is counted once', async () => {
  await open({ ...ok, sales: { added: 0, already: 1, lost: [] } });
  expect(await save()).toContain('1 sale was already saved, so it is counted once.');
});

it.each([['the answer names them', { sales: { added: 0, already: 0, lost: ['ZZA.AX', 'ZZB.AX', 'ZZC.AX', 'ZZD.AX'] } }], ['the answer says nothing of them', {}]])(
  'says the sales could not be saved and the holdings were, when %s',
  async (_when, answer) => {
    await open({ ...ok, ...answer });
    const said = await save();
    // Four names were ticked and two of them have sales only, so two holdings is every one.
    expect(said).toContain('Saved 2 holdings.');
    expect(said).toContain('Your sales of ZZA.AX, ZZB.AX, ZZC.AX, ZZD.AX could not be saved.Your holdings were.');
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
  expect(screen.getByText('4 of 4 names selected')).toBeTruthy();
  const row = screen.getByRole('checkbox', { name: /ZZC\.AX/ }).closest('li')!;
  expect(row.textContent).toBe('ZZC.AXAll sold10 sold at AUD 150.004 May 2026 · Brokerage 10.00');
  expect(screen.getByRole('checkbox', { name: /ZZD\.AX/ }).closest('li')!.textContent).toBe('ZZD.AXSold, purchase not in the file10 sold at AUD 150.004 May 2026 · Brokerage 10.00');
  await save();
  expect(sent.holdings!.map(({ symbol }) => symbol)).toEqual(['ZZA.AX', 'ZZB.AX']);
  expect(sent.sales!.map(({ symbol }) => symbol).sort()).toEqual(['ZZA.AX', 'ZZB.AX', 'ZZC.AX', 'ZZD.AX']);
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

const own = (symbol: string) => ({ symbol, quantity: 10, averageBuyPrice: 100 });

it('says when a share the file shows all sold is still held, before and after Save, and does not touch it', async () => {
  await open({ ...ok, sales: { added: 2, already: 0, lost: [] } }, ALL_SOLD, 'ZZC.AX', [own('ZZC.AX')]);
  expect(screen.getByRole('checkbox', { name: /ZZC\.AX/ }).closest('li')!.textContent).toContain('Still in your holdings');
  fireEvent.click(screen.getByRole('button', { name: 'Save 1 name' }));
  const status = (await screen.findByText('Saved 2 sales from the file.')).closest('[role="status"]')!;
  expect([...status.querySelectorAll('p')].map((line) => line.textContent)).toEqual(['Saved 2 sales from the file.', 'ZZC.AX is still in your holdings.', 'Check it there.']);
  expect(sent).toMatchObject({ holdings: [], replace: [] });
  expect(screen.getByRole('button', { name: 'View holdings' })).toBeTruthy();
});

it('takes the same code on another market for another share, and goes to the sales when there is no holding to see', async () => {
  await open({ ...ok, sales: { added: 2, already: 0, lost: [] } }, ALL_SOLD, 'ZZC.AX', [own('ZZC')]);
  expect(screen.queryByText('Still in your holdings')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Save 1 name' }));
  await screen.findByText('Saved 2 sales from the file.');
  expect(screen.queryByText(/still in your holdings/)).toBeNull();
  expect(screen.queryByRole('button', { name: 'View holdings' })).toBeNull();
  expect(screen.getByRole('link', { name: 'View sales' }).getAttribute('href')).toBe('/portfolio/sold');
});

it('offers no page to look at when nothing was saved', async () => {
  await open({ ...ok, sales: { added: 0, already: 0, lost: ['ZZC.AX'] } }, ALL_SOLD, 'ZZC.AX');
  fireEvent.click(screen.getByRole('button', { name: 'Save 1 name' }));
  await screen.findByText('Your sales of ZZC.AX could not be saved.');
  expect(screen.queryByRole('link', { name: 'View sales' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'View holdings' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Import another file' })).toBeTruthy();
});

const refused = ['ZZA.AX', 'ZZB.AX'].map((symbol) => ({ symbol, reason: 'No.' }));
it.each([
  ['the sales, when they alone were saved', { failed: refused, sales: { added: 1, already: 0, lost: [] } }, ['View sales', 'Import another file']],
  ['no page, when nothing was saved', { failed: refused, sales: { added: 0, already: 0, lost: ['ZZC.AX'] } }, ['Import another file']],
  ['the holdings, when one may have changed', { failed: refused, checkHoldings: ['ZZA.AX'], sales: { added: 1, already: 0, lost: [] } }, ['View holdings', 'Import another file']],
  ['the holdings, when they were already there', { held: ['ZZA.AX', 'ZZB.AX'], sales: { added: 1, already: 0, lost: [] } }, ['View holdings', 'Import another file']],
])('after no holding was saved, leads to %s', async (_where, answer, buttons) => {
  await open({ ...ok, ...answer, ok: !('failed' in answer) });
  await save();
  expect([...document.querySelectorAll('a, button')].map((action) => action.textContent)).toEqual(buttons);
});

it('shows only what was saved after Save, and brings back the file box and the guides for another file', async () => {
  await open({ ...ok, sales: { added: 3, already: 0, lost: [] } });
  await save();
  const start = ['Choose a file or drop it here', 'How to get your file', /^This is not tax advice/];
  for (const words of start) expect(screen.queryByText(words)).toBeNull();
  expect(screen.getAllByRole('button').map((button) => button.textContent)).toEqual(['View holdings', 'Import another file']);
  fireEvent.click(screen.getByRole('button', { name: 'Import another file' }));
  for (const words of start) expect(screen.getByText(words)).toBeTruthy();
  expect(screen.queryByRole('status')).toBeNull();
  expect(document.activeElement).toBe(screen.getByLabelText(/choose a file/i));
});

it('leaves the file, the rows and Save once a file is read, with the rest under How this works and nothing dropped', async () => {
  render(<ImportHoldings held={[]} />);
  const before = ['How to get your file', 'Choose a file or drop it here', 'Your file is read on this device and is never uploaded.', 'Its share codes are looked up for share splits, with no quantity, price or date.', 'Lyra is in pilot. Check each row against your broker before you rely on it.', "This is not tax advice. For tax, use your broker's own statements."];
  const sentLine = 'When you press Save in an account, the names you tick are sent, with their sales in this file.';
  for (const words of [...before, sentLine]) expect(screen.getByText(words)).toBeTruthy();
  cleanup();
  await open(ok);
  const more = screen.getByText('How this works').closest('details')!;
  expect(more.open).toBe(false);
  for (const words of [...before, 'The trades run from 3 Feb 2025 to 4 May 2026.', 'Sales are taken off your oldest buys first.']) expect(screen.getByText(words).closest('details')).not.toBeNull();
  for (const words of [...before.slice(1), 'The trades run from 3 Feb 2025 to 4 May 2026.']) expect(more.contains(screen.getByText(words))).toBe(true);
  // The broker rows inside turn their arrows by their own state, so they do not share the outer row's group.
  expect(more.classList.contains('group/open')).toBe(false);
  const form = screen.getByRole('button', { name: /^save/i }).closest('form')!;
  for (const words of [sentLine, 'Check each quantity against your broker.', 'trades.csv']) expect(form.contains(screen.getByText(words))).toBe(true);
  expect(form.textContent).not.toMatch(/\d{4}-\d\d-\d\d/);
});

it('keeps in view a note that asks the reader to check something', async () => {
  const file = ['Symbol,Side,Units,Price,Currency', 'ZZA.AX,Buy,10,100,AUD'].join('\n');
  await open(ok, file);
  const form = screen.getByRole('button', { name: /^save/i }).closest('form')!;
  expect(form.textContent).toContain('This file has no date column; rows are imported without a trade date.');
});
