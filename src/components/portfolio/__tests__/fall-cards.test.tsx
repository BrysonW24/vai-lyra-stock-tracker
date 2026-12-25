// @vitest-environment jsdom
/** How far down from the top, on the page: what it asks, what it saves, what it opens and every state it can be in. */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FallCards, NameFallPage } from '@/components/portfolio/FallCards';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { requestPortfolioFrame } from '@/lib/request-portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

vi.mock('@/lib/request-portfolio-frame', () => ({ requestPortfolioFrame: vi.fn() }));
vi.mock('@/lib/request-holding-closes', () => ({ requestHoldingCloses: vi.fn() }));

const closes = vi.mocked(requestHoldingCloses);
const LAST = Date.parse(new Date().toISOString().slice(0, 10));
const DATES = Array.from({ length: 300 }, (_, at) => new Date(LAST - (299 - at) * 86_400_000).toISOString().slice(0, 10));
const line = (last: number, low = last) => ({ dates: DATES, closes: DATES.map((_, at) => (at === 150 ? low : at > 280 ? last : 100)), lastDayFinished: true });
const held = (symbol: string, patch: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({ symbol, quantity: 10, averagePrice: 100, currentPrice: 100, marketValue: 1000, currency: 'USD', purchaseDate: DATES[0], ...patch }) as PortfolioHolding;
const BOOK = [held('NWR'), held('OAK')];

/** The limit route, answering with what it is given and then with what it was sent. */
let saved: { ok: boolean; limitPct?: number | null; unavailable?: boolean };
const sent: Array<{ method: string; body: unknown }> = [];
beforeEach(() => {
  saved = { ok: true, limitPct: null };
  sent.length = 0;
  vi.mocked(requestPortfolioFrame).mockResolvedValue({ audPerUsd: 1.5, rateSession: null, indices: { USD: null, AUD: null } });
  closes.mockResolvedValue({ NWR: line(100, 92), OAK: line(100, 92) });
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    if (init.method !== 'GET') sent.push({ method: init.method!, body: init.body ? JSON.parse(String(init.body)) : null });
    if (init.method === 'PUT' && saved.ok) saved = { ok: true, ...JSON.parse(String(init.body)) };
    if (init.method === 'DELETE') saved = { ok: true, limitPct: null };
    return { ok: true, json: async () => saved };
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  window.localStorage.clear();
});

const onOpen = vi.fn();
const show = (holdings = BOOK, account = true) =>
  render(<FallCards holdings={holdings} account={account} currency="USD" nowOf={() => ({ price: 'US$100.00', move: { text: '+0.8% today', tone: 'up' } })} onOpen={onOpen} />);
const yours = () => screen.getByRole('region', { name: 'How far below your peak' });

describe('the limit', () => {
  it('asks when there is none, starts empty, refuses what is not a limit, saves, changes and removes', async () => {
    const { container } = show();
    fireEvent.click(await screen.findByRole('button', { name: 'Set it' }));
    expect(container.querySelector('[data-line="limit"]')).toBeNull();
    const box = () => screen.getByRole('textbox', { name: 'Percent below your peak' }) as HTMLInputElement;
    expect(box().value).toBe('');
    expect(box().placeholder).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Enter a whole number from 1 to 90.')).toBeTruthy();
    expect(sent).toEqual([]);

    fireEvent.change(box(), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await within(yours()).findByText('Your limit is -20%')).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(sent).toEqual([{ method: 'PUT', body: { limitPct: 20 } }]);
    expect(within(yours()).getByRole('img').querySelector('[data-line="limit"]')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Set it' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Change your limit' }));
    expect(box().value).toBe('20');
    fireEvent.click(screen.getByRole('button', { name: 'Remove my limit' }));
    expect(await screen.findByRole('button', { name: 'Set it' })).toBeTruthy();
    expect(sent[1]!.method).toBe('DELETE');
  });

  it('keeps the sheet open and says so when it did not save', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Set it' }));
    saved = { ok: false };
    fireEvent.change(screen.getByRole('textbox', { name: 'Percent below your peak' }), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toBe('That did not save. Try again.');
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('draws the fall and asks for nothing while there is nowhere to keep one', async () => {
    saved = { ok: false, unavailable: true };
    show();
    expect(await screen.findByText('-8.0%')).toBeTruthy();
    expect(screen.getByText("Your own limit can't be saved yet, so none is drawn.")).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Set it' })).toBeNull();
  });

  it('stays in this browser without an account', async () => {
    window.localStorage.setItem('lyra.fall.limit', '20');
    show(BOOK, false);
    expect(await screen.findByText('Your limit is -20%')).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('the states', () => {
  it('past the limit says so once, and opens the name that lost most', async () => {
    saved = { ok: true, limitPct: 20 };
    closes.mockResolvedValue({ NWR: line(60), OAK: line(90) });
    show();
    expect(await screen.findByText('-25.0%')).toBeTruthy();
    expect(within(yours()).getAllByText(/Past your 20% limit since/)).toHaveLength(1);
    expect(screen.getByText('To get back to your peak').closest('li')!.textContent).toContain('+33.3%');
    fireEvent.click(screen.getByRole('button', { name: /NWR did most of it/ }));
    expect(onOpen).toHaveBeenCalledWith('NWR');
  });

  it('says the prices did not load, draws nothing, and tries again', async () => {
    closes.mockResolvedValueOnce(null);
    show();
    expect(await screen.findByText('Your past prices did not load.')).toBeTruthy();
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Each name, below its own peak' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('-8.0%')).toBeTruthy();
  });

  it('with no purchase dates has no line, says why, and still draws each name', async () => {
    show([held('NWR', { purchaseDate: undefined }), held('OAK', { purchaseDate: undefined })]);
    expect(await screen.findByText('There is no line for your holdings yet.')).toBeTruthy();
    expect(screen.getByText('Not in the line: NWR and OAK (no purchase date).')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open NWR to add its purchase date' })).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Your names' })).getAllByRole('button')).toHaveLength(2);
  });

  it('is busy while it reads', async () => {
    show();
    expect(yours().getAttribute('aria-busy')).toBe('true');
    await waitFor(() => expect(yours().getAttribute('aria-busy')).toBeNull());
  });

  it('keeps a saved limit changeable while there is no line to draw it on', async () => {
    saved = { ok: true, limitPct: 20 };
    const short = { dates: DATES.slice(-6), closes: [100, 100, 99, 98, 99, 98], lastDayFinished: true };
    closes.mockResolvedValue({ NWR: short, OAK: short });
    show([held('NWR', { purchaseDate: DATES[294] }), held('OAK', { purchaseDate: DATES[294] })]);
    expect(await screen.findByText('6 days of prices so far')).toBeTruthy();
    expect(screen.getByText('Your limit is -20%')).toBeTruthy();
    cleanup();
    show([held('NWR', { purchaseDate: undefined })]);
    expect(await screen.findByText('There is no line for your holdings yet.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change your limit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove my limit' }));
    await waitFor(() => expect(screen.queryByText('Your limit is -20%')).toBeNull());
  });
});

describe('the names', () => {
  it('opens a name from its tile, and shows the first six of many', async () => {
    const many = ['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG', 'HHH'];
    closes.mockResolvedValue(Object.fromEntries(many.map((symbol) => [symbol, line(98, 89)])));
    show(many.map((symbol) => held(symbol)));
    const list = await screen.findByRole('list', { name: 'Your names' });
    expect(within(list).getAllByRole('button')).toHaveLength(6);
    expect(within(list).getAllByRole('button')[0]!.textContent).toContain('2.0% below, 11% at worst');
    fireEvent.click(within(list).getAllByRole('button')[0]!);
    expect(onOpen).toHaveBeenCalledWith('AAA');
    fireEvent.click(screen.getByRole('button', { name: 'Show all 8' }));
    expect(within(list).getAllByRole('button')).toHaveLength(8);
  });

  it('one name with no prices says so by name, as its tile does', async () => {
    closes.mockResolvedValue({ GONE: null });
    render(<NameFallPage symbol="GONE" now={{ price: null, move: null }} currency="USD" account onBack={vi.fn()} />);
    expect(await screen.findByText('No past prices were read for GONE.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('one name opened: where it is, its peak, the rise back, your note, and the way back', async () => {
    const onBack = vi.fn();
    saved = { ok: true, limitPct: 20 };
    closes.mockResolvedValue({ NWR: line(80, 70) });
    render(<NameFallPage symbol="NWR" now={{ company: 'Northwind Robotics', price: 'US$80.00', move: null }} currency="USD" account reason="Made-up reason" onBack={onBack} />);
    expect(await screen.findByText('-20.0%')).toBeTruthy();
    expect(screen.getByText(/^It went past 20% in /)).toBeTruthy();
    expect(screen.getByText('To get back there').closest('li')!.textContent).toContain('+25.0%');
    expect(screen.getByText('Made-up reason')).toBeTruthy();
    expect(within(screen.getByRole('radiogroup', { name: 'Period of the fall' })).getAllByRole('radio').map((radio) => radio.textContent)).toEqual(['6M', '1Y', '5Y']);
    fireEvent.click(screen.getByRole('button', { name: 'Back to Portfolio' }));
    expect(onBack).toHaveBeenCalled();
  });
});
