// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PortfolioHolding } from '@/types/scanner';

const request = vi.fn();
vi.mock('@/lib/request-holding-actions', () => ({
  holdingsKey: (held: Array<{ symbol: string }>) => [...new Set(held.map(({ symbol }) => symbol))].sort().join(','),
  requestHoldingActions: (key: string, account: boolean) => request(key, account),
}));
vi.mock('@/lib/request-portfolio-frame', () => ({ requestPortfolioFrame: async () => null }));
import { DividendsComingCard } from '../DividendsComingCard';

const day = (from: number) => new Date(Date.now() + from * 86_400_000).toISOString().slice(0, 10);
const paid = (from: number) => ({ currency: 'USD', dividends: [{ exDate: day(from), amount: 1 }], splits: [], closes: {}, readAt: new Date().toISOString() });
const held = (symbol: string, patch: Partial<PortfolioHolding> = {}): PortfolioHolding =>
  ({ symbol, quantity: 10, currency: 'USD', currentPrice: 50, marketValue: 500, averageBuyPrice: 40, ...patch }) as PortfolioHolding;
const draw = (holdings: PortfolioHolding[]) =>
  render(<DividendsComingCard holdings={holdings} account currencies={['USD']} into={(amount, from, to) => (from === to ? amount : null)} />);
const card = () => screen.getByRole('region', { name: 'Dividends coming' });

// Braces matter: a function handed back here is run as clean-up, and this mock can wait for ever.
beforeEach(() => {
  request.mockReset();
});
afterEach(cleanup);

describe('Dividends coming on Portfolio', () => {
  it('keeps its place while dividends are read, then draws a dot a date and says it is an estimate', async () => {
    let answer: (value: unknown) => void = () => {};
    request.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    draw([held('EXA'), held('EXB')]);
    expect(card().getAttribute('aria-busy')).toBe('true');
    expect(card().textContent).toContain('Reading dividends');
    answer({ EXA: paid(-334), EXB: paid(-304) });
    expect(await within(card()).findByRole('list', { name: 'Dividends by holding' })).toBeTruthy();
    expect(card().getAttribute('aria-busy')).toBeNull();
    expect(card().querySelectorAll('[data-date-dot]')).toHaveLength(2);
    expect(card().textContent).toContain("from last year's dates and amounts");
    expect(card().textContent).toContain('the ex-dividend date, and the money comes later');
    expect(card().textContent).toContain('Amounts are before tax.');
    expect(within(card()).getByRole('img').getAttribute('aria-label')).toMatch(/^Dividends in the next three months: EXA .*about US\$10; EXB /);
  });

  it('waits in the shape it will have: its sentences and a row a holding, up to the six it lists', () => {
    request.mockReturnValue(new Promise(() => {}));
    const rows = () => card().querySelectorAll('[data-skeleton="row"]').length;
    const { unmount } = draw([held('EXA'), held('EXB'), held('OLD', { retired: true })]);
    expect(rows()).toBe(2);
    const room = [...card().querySelectorAll('p')];
    expect(room[0]!.textContent).toContain('Amounts are before tax.');
    // Room only: nothing is shown or read out before it is known.
    expect(room.every((line) => line.classList.contains('invisible') && line.closest('[aria-hidden]'))).toBe(true);
    unmount();
    draw(['EXA', 'EXB', 'EXC', 'EXD', 'EXE', 'EXF', 'EXG', 'EXH'].map((name) => held(name)));
    expect(rows()).toBe(6);
  });

  it('says it could not read them, and never that none are due', async () => {
    request.mockResolvedValue(null);
    draw([held('EXA')]);
    expect(await screen.findByText('Dividends could not be read just now.')).toBeTruthy();
    expect(card().textContent).not.toMatch(/none/i);
  });

  it('says so when nothing held pays a dividend', async () => {
    request.mockResolvedValue({ EXA: { ...paid(-334), dividends: [] } });
    draw([held('EXA')]);
    expect(await screen.findByText('None of your holdings paid a dividend in the last year.')).toBeTruthy();
    expect(card().querySelectorAll('[data-date-dot]')).toHaveLength(0);
  });

  it('lists the six soonest, keeps a dot for every date, and offers the rest', async () => {
    const names = ['EXA', 'EXB', 'EXC', 'EXD', 'EXE', 'EXF', 'EXG'];
    request.mockResolvedValue(Object.fromEntries(names.map((name, place) => [name, paid(-354 + place * 10)])));
    draw(names.map((name) => held(name)));
    const list = await within(card()).findByRole('list', { name: 'Dividends by holding' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(6);
    expect(card().querySelectorAll('[data-date-dot]')).toHaveLength(7);
    fireEvent.click(screen.getByRole('button', { name: 'Show all 7 holdings with a dividend coming' }));
    expect(within(list).getAllByRole('listitem')).toHaveLength(7);
  });

  it('expects nothing of a retired holding, shares the figures’ own read, and is not there for a book of only those', async () => {
    request.mockResolvedValue({ EXA: paid(-334), OLD: paid(-324) });
    const { unmount } = draw([held('EXA'), held('OLD', { retired: true })]);
    const list = await within(card()).findByRole('list', { name: 'Dividends by holding' });
    expect(list.textContent).not.toContain('OLD');
    expect(request).toHaveBeenLastCalledWith('EXA,OLD', true);
    unmount();
    expect(draw([held('OLD', { retired: true })]).container.innerHTML).toBe('');
  });
});
