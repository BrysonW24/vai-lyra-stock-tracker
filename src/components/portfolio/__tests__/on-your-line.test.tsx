// @vitest-environment jsdom
/** Marks on your line and the list under it, on Portfolio's first card (portfolio-v3.html, frames 1 and 1a). */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgainstIndexCard } from '@/components/portfolio/AgainstIndexCard';
import { requestHoldingActions } from '@/lib/request-holding-actions';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { requestPortfolioFrame } from '@/lib/request-portfolio-frame';
import { readSales } from '@/lib/saved-sales-client';
import type { PortfolioHolding } from '@/types/scanner';

vi.mock('@/lib/request-portfolio-frame', () => ({ requestPortfolioFrame: vi.fn() }));
vi.mock('@/lib/request-holding-closes', () => ({ requestHoldingCloses: vi.fn() }));
vi.mock('@/lib/request-holding-actions', async (original) => ({
  ...(await original<typeof import('@/lib/request-holding-actions')>()),
  requestHoldingActions: vi.fn(),
}));
vi.mock('@/lib/saved-sales-client', async (original) => ({ ...(await original<typeof import('@/lib/saved-sales-client')>()), readSales: vi.fn() }));

const DAYS = ['2026-01-02', '2026-01-05', '2026-03-02', '2026-06-01', '2026-09-01', '2026-11-27', '2026-12-04'];
const on = (closes: number[]) => ({ dates: DAYS, closes });
const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'TSTA', quantity: 10, averagePrice: 100, currentPrice: 150, marketValue: 1500, currency: 'USD', purchaseDate: '2026-01-05', ...patch }) as PortfolioHolding;
const sold = { id: 's1', symbol: 'TSTB', currency: 'USD', shares: 4, price: 50, brokerage: null, soldOn: '2026-09-01', savedAt: '2026-09-02T00:00:00Z', broker: null };

beforeEach(() => {
  vi.mocked(requestPortfolioFrame).mockResolvedValue({ audPerUsd: 1.5, rateSession: '2026-12-04', indices: { USD: on([98, 100, 105, 110, 115, 118, 120]), AUD: null } });
  vi.mocked(requestHoldingCloses).mockResolvedValue({ TSTA: on([95, 100, 120, 130, 140, 146, 150]), 'TSTD.AX': on([95, 100, 120, 130, 140, 146, 150]) });
  vi.mocked(requestHoldingActions).mockResolvedValue({ TSTA: { currency: 'USD', dividends: [], splits: [], closes: {}, readAt: '' } } as never);
  vi.mocked(readSales).mockResolvedValue({ state: 'ready', sales: [sold] });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});
const listed = () => screen.findByRole('region', { name: 'On your line' });

describe('marks on your line', () => {
  it('draws a mark for the purchase and one for the sale, names the shapes, and opens one mark’s words at a press', async () => {
    const { container } = render(<AgainstIndexCard holdings={[held({})]} account />);
    await listed();
    expect([...container.querySelectorAll('[data-pin]')].map((mark) => mark.getAttribute('data-pin'))).toEqual(['buy', 'sell']);
    expect(within(screen.getByRole('list', { name: 'Marks on the line' })).getAllByRole('listitem').map((key) => key.textContent)).toEqual(['Bought', 'Sold']);
    const mark = screen.getByRole('button', { name: 'Sold · 1 Sep 2026, 4 TSTB at US$50.00' });
    expect(container.querySelector('[data-pin-label]')).toBeNull();
    fireEvent.click(mark);
    expect(container.querySelector('[data-pin-label]')!.textContent).toBe('Sold · 1 Sep 20264 TSTB at US$50.00');
    // Another period has marks of its own, so none of them opens already open.
    fireEvent.click(screen.getByRole('radio', { name: '1Y' }));
    expect(container.querySelector('[data-pin-label]')).toBeNull();
  });

  it('lists them under the card, the newest first: a sale opens the saved sales, a purchase opens its holding', async () => {
    const onOpen = vi.fn();
    render(<AgainstIndexCard holdings={[held({})]} account onOpen={onOpen} />);
    const rows = within(await listed()).getAllByRole('listitem');
    expect(rows.map((row) => row.textContent)).toEqual(['Sold 4 TSTB1 Sep 2026 · US$50.00 each', 'Bought TSTA5 Jan 2026 · 10 still held, US$100.00 each']);
    expect(within(rows[0]!).getByRole('link').getAttribute('href')).toBe('/portfolio/sold');
    fireEvent.click(within(rows[1]!).getByRole('button'));
    expect(onOpen).toHaveBeenCalledWith('TSTA');
  });

  it('says so when nothing happened in the period', async () => {
    render(<AgainstIndexCard holdings={[held({})]} account />);
    await listed();
    fireEvent.click(screen.getByRole('radio', { name: '1W' }));
    expect(within(await listed()).getByText('No purchase, sale or dividend is saved for this period.')).toBeTruthy();
  });

  it('shows the first five of a long list, with the rest one press away', async () => {
    const sales = Array.from({ length: 7 }, (_, i) => ({ ...sold, id: `s${i}`, shares: i + 1 }));
    vi.mocked(readSales).mockResolvedValue({ state: 'ready', sales });
    render(<AgainstIndexCard holdings={[held({})]} account />);
    const card = await listed();
    expect(within(card).getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(within(card).getByRole('button', { name: 'Show all 8 on your line' }));
    expect(within(card).getAllByRole('listitem')).toHaveLength(8);
  });

  it('has no marks or list over By holding, or for a book with no one line of its own', async () => {
    render(<AgainstIndexCard holdings={[held({})]} account />);
    await listed();
    const byHolding = screen.getByRole('radio', { name: 'By holding' });
    byHolding.focus();
    fireEvent.click(byHolding);
    expect(screen.queryByRole('region', { name: 'On your line' })).toBeNull();
    // The list goes and the card stays: the keyboard is still on the switch.
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'By holding' }));
    cleanup();
    vi.mocked(readSales).mockClear();
    // Australian shares alone have no one line, so no marks and no sales read.
    render(<AgainstIndexCard holdings={[held({ symbol: 'TSTD.AX', currency: 'AUD' })]} account />);
    await screen.findByRole('list', { name: 'Holdings in the chart' });
    expect(screen.queryByRole('region', { name: 'On your line' })).toBeNull();
    expect(readSales).not.toHaveBeenCalled();
  });

  it('marks the one line of a book with US and Australian shares too, once the daily rates are read', async () => {
    vi.mocked(requestPortfolioFrame).mockResolvedValue({
      audPerUsd: 1.5, rateSession: '2026-12-04', indices: { USD: on([98, 100, 105, 110, 115, 118, 120]), AUD: null },
      rates: { dates: DAYS, audPerUsd: DAYS.map(() => 1.5), source: 'European Central Bank', readOn: '2026-12-05' },
    });
    const { container } = render(<AgainstIndexCard holdings={[held({}), held({ symbol: 'TSTD.AX', currency: 'AUD' })]} account />);
    const rows = within(await listed()).getAllByRole('listitem').map((row) => row.textContent);
    expect(readSales).toHaveBeenCalled();
    // Each mark keeps the money it was paid in, as the reader's broker records it.
    expect(rows).toContain('Bought TSTA5 Jan 2026 · 10 still held, US$100.00 each');
    expect(rows).toContain('Sold 4 TSTB1 Sep 2026 · US$50.00 each');
    expect(container.querySelector('[data-pin]')).not.toBeNull();
  });

  it('asks for no sales without an account', async () => {
    render(<AgainstIndexCard holdings={[held({})]} />);
    expect(within(await listed()).getAllByRole('listitem')).toHaveLength(1);
    expect(readSales).not.toHaveBeenCalled();
  });
});
