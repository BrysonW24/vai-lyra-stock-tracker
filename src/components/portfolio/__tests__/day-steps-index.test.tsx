// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { DayStepsCard } from '@/components/portfolio/DayStepsCard';
import type { DayParts } from '@/lib/portfolio-figures';
import type { FrameMarket } from '@/lib/request-portfolio-frame';

const frame = vi.hoisted(() => ({ read: null as unknown, pending: false }));
vi.mock('@/lib/request-portfolio-frame', () => ({
  requestPortfolioFrame: () => (frame.pending ? new Promise(() => undefined) : Promise.resolve(frame.read)),
}));

afterEach(cleanup);

// Friday 25 Dec 2026, 3pm in Sydney.
const NOW = new Date('2026-12-25T04:00:00Z');
const market = (closes: number[] | null): FrameMarket => ({
  audPerUsd: null, rateSession: null,
  indices: { USD: closes ? { dates: ['2026-12-23', '2026-12-24'], closes } : null, AUD: { dates: ['2026-12-23', '2026-12-24'], closes: [100, 150] } },
});
const day = (currency: string, when: string): DayParts => ({
  figure: { currency, money: 300, pct: 0.7, read: 2, of: 2, leftOut: [], when },
  pushes: [{ symbol: `${currency}1`, points: 0.5, money: 200 }, { symbol: `${currency}2`, points: 0.2, money: 100 }],
});
const show = async (days: DayParts[], read: FrameMarket | null) => {
  Object.assign(frame, { read, pending: false });
  render(<DayStepsCard days={days} now={NOW} />);
  await screen.findByText(/S&P 500 (rose|fell|was flat)|No index price/);
};

describe("what moved your portfolio, with the S&P 500's day", () => {
  it("has the drawing's title with the day, and the index's move with its day and source", async () => {
    await show([day('USD', 'on Thursday')], market([1000, 1003]));
    expect(screen.getByRole('heading', { name: 'What moved your portfolio on Thursday' })).toBeTruthy();
    expect(screen.getByText('The S&P 500 rose 0.3% on Thursday.')).toBeTruthy();
    expect(screen.getByText('S&P 500 daily closes: Yahoo Finance')).toBeTruthy();
  });

  it('names both days for a book that moved on another day', async () => {
    await show([day('AUD', 'on Friday')], market([1000, 990]));
    expect(screen.getByText("The S&P 500 fell 1.0% on Thursday; your holdings' moves are from Friday.")).toBeTruthy();
  });

  it('says no index price when the read failed or had no S&P 500, with no percent and no source', async () => {
    for (const read of [null, market(null)]) {
      await show([day('USD', 'on Thursday')], read);
      expect(screen.getByText('No index price for the S&P 500 just now.')).toBeTruthy();
      expect(screen.queryByText(/S&P 500 (rose|fell|was flat|is)/)).toBeNull();
      expect(screen.queryByText(/Yahoo Finance/)).toBeNull();
      cleanup();
    }
  });

  it('says the index once when there is a card for each currency', async () => {
    await show([day('AUD', 'on Thursday'), day('USD', 'on Thursday')], market([1000, 1003]));
    expect(screen.getAllByRole('heading')).toHaveLength(2);
    expect(screen.getAllByText('The S&P 500 rose 0.3% on Thursday.')).toHaveLength(1);
  });

  it('holds the line while the index is read, and claims no move', () => {
    Object.assign(frame, { read: null, pending: true });
    render(<DayStepsCard days={[day('USD', 'on Thursday')]} now={NOW} />);
    expect(screen.getByText('Reading the S&P 500')).toBeTruthy();
    // The source's line is already there, so the card is the same height once the move is in.
    expect(screen.getByText('S&P 500 daily closes: Yahoo Finance')).toBeTruthy();
    expect(screen.queryByText(/rose|fell|No index price/)).toBeNull();
  });
});
