// @vitest-environment jsdom
/** A small chart for each holding on Portfolio (portfolio-v3.html), following the period picked on the first card. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgainstIndexCard } from '@/components/portfolio/AgainstIndexCard';
import { HoldingTilesCard } from '@/components/portfolio/HoldingTilesCard';
import { useBookLines } from '@/components/portfolio/useBookLines';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { requestPortfolioFrame } from '@/lib/request-portfolio-frame';
import type { PortfolioHolding } from '@/types/scanner';

vi.mock('@/lib/request-portfolio-frame', () => ({ requestPortfolioFrame: vi.fn() }));
vi.mock('@/lib/request-holding-closes', () => ({ requestHoldingCloses: vi.fn() }));
vi.mock('@/lib/request-holding-actions', async (original) => ({
  ...(await original<typeof import('@/lib/request-holding-actions')>()),
  requestHoldingActions: vi.fn(async () => null),
}));

const DAYS = ['2026-01-02', '2026-01-05', '2026-06-01', '2026-11-27', '2026-12-02', '2026-12-03', '2026-12-04'];
const on = (closes: number[]) => ({ dates: DAYS, closes });
const held = (patch: Partial<PortfolioHolding>): PortfolioHolding =>
  ({ symbol: 'NVDA', quantity: 10, averagePrice: 100, currentPrice: 150, marketValue: 1500, currency: 'USD', purchaseDate: '2026-01-05', ...patch }) as PortfolioHolding;

const closes = vi.mocked(requestHoldingCloses);
beforeEach(() => {
  vi.mocked(requestPortfolioFrame).mockResolvedValue({ audPerUsd: 1.5, rateSession: '2026-12-04', indices: { USD: on([98, 100, 110, 117, 118, 119, 120]), AUD: null } });
  closes.mockResolvedValue({ NVDA: on([95, 100, 130, 144, 146, 148, 150]), 'CBA.AX': on([95, 100, 104, 105, 106, 107, 108]) });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

/** The two cards on one page, as Portfolio places them. */
function Page({ holdings }: { holdings: PortfolioHolding[] }) {
  const lines = useBookLines(holdings, false);
  return (
    <>
      <AgainstIndexCard holdings={holdings} lines={lines} />
      <HoldingTilesCard
        holdings={holdings}
        lines={lines}
        moveOf={() => 0.8}
        whenOf={() => 'today'}
        companyOf={() => undefined}
        hrefOf={(holding) => (holding.symbol === 'NVDA' ? '/tickers/NVDA' : undefined)}
      />
    </>
  );
}
const tiles = async () => within(await screen.findByRole('list', { name: 'A small chart for each holding' })).getAllByRole('listitem');

describe('a small chart for each holding', () => {
  it('follows the period picked on the first card', async () => {
    render(<Page holdings={[held({}), held({ symbol: 'CBA.AX', currency: 'AUD', currentPrice: 108, marketValue: 1080 })]} />);
    const card = screen.getByRole('region', { name: 'Your holdings' });
    // From the price paid, 100, to the last close.
    expect((await tiles()).map((tile) => tile.textContent)).toEqual([expect.stringContaining('NVDA+50.0%'), expect.stringContaining('CBA.AX+8.0%')]);
    expect(card.textContent).toContain('Since you bought.');

    fireEvent.click(screen.getByRole('radio', { name: '1W' }));
    await vi.waitFor(() => expect(card.textContent).toContain('Over 1 week.'));
    // From the close of 27 November: 144 to 150, and 105 to 108.
    expect((await tiles()).map((tile) => tile.textContent)).toEqual([expect.stringContaining('NVDA+4.2%'), expect.stringContaining('CBA.AX+2.9%')]);
  });

  it('shows the price and the day’s move, and opens only a holding that has a page', async () => {
    render(<Page holdings={[held({}), held({ symbol: 'CBA.AX', currency: 'AUD', currentPrice: 108, marketValue: 1080 })]} />);
    const [nvda, cba] = await tiles();
    expect(nvda!.textContent).toContain('$150.00+0.8% today');
    expect(within(nvda!).getByRole('link').getAttribute('href')).toBe('/tickers/NVDA');
    expect(cba!.textContent).toContain('A$108.00');
    expect(within(cba!).queryByRole('link')).toBeNull();
  });

  it('is an outline while the daily prices are read, and keeps every price when they could not be', async () => {
    let answer: (read: null) => void = () => undefined;
    closes.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    render(<Page holdings={[held({})]} />);
    const card = screen.getByRole('region', { name: 'Your holdings' });
    expect(card.getAttribute('aria-busy')).toBe('true');
    expect(card.textContent).not.toContain('$150.00');
    answer(null);
    const [tile] = await tiles();
    expect(tile!.textContent).toContain('No daily prices read');
    expect(tile!.textContent).toContain('$150.00');
    expect(card.getAttribute('aria-busy')).toBeNull();
  });

  it('draws nothing and reads nothing with no holdings', () => {
    const { container } = render(<Page holdings={[]} />);
    expect(container.textContent).toBe('');
    expect(closes).not.toHaveBeenCalled();
  });
});
