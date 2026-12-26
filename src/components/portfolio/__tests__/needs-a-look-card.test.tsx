// @vitest-environment jsdom
/** "Needs a look" on Portfolio: what it says is tested in lib/portfolio-look; here is what the card draws and opens. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NeedsALookCard } from '@/components/portfolio/NeedsALookCard';
import type { CalendarEvent } from '@/lib/calendar';
import { lookCalendar } from '@/lib/portfolio-look';
import type { PortfolioHolding } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

const at = vi.hoisted(() => ({ closes: null as unknown, wait: false }));
vi.mock('@/lib/request-holding-closes', () => ({ requestHoldingCloses: () => (at.wait ? new Promise(() => {}) : Promise.resolve(at.closes)) }));
vi.mock('@/lib/request-portfolio-frame', () => ({ requestPortfolioFrame: async () => null }));

const DAYS = ['2026-11-20', '2026-11-23', '2026-12-08', '2026-12-23'];
const month = (from: number, to: number) => ({ dates: DAYS, closes: [from, from, (from + to) / 2, to] });
const held = (symbol: string) =>
  ({ id: `row-${symbol}`, symbol, quantity: 10, averagePrice: 100, currentPrice: 100, marketValue: 1000, unrealisedPnl: 0, unrealisedPnlPercent: 0, portfolioWeight: 20, currency: 'AUD', purchaseDate: '2024-03-01', riskState: 'neutral', priceAsOf: '2026-12-23T05:10:00Z', scanned: true }) as unknown as PortfolioHolding;
const book = ['CBA.AX', 'BHP.AX', 'CSL.AX', 'WES.AX', 'NAB.AX'].map(held);
const event = (type: string, ticker: string | null, date: string) => ({ id: `${type}-${date}`, date, type, ticker, title: 'x', importance: 'low' }) as CalendarEvent;
const props = (over: Partial<ComponentProps<typeof NeedsALookCard>> = {}): ComponentProps<typeof NeedsALookCard> => ({
  holdings: book, onDevice: false, hrefOf: (row) => `/tickers/${row.symbol}`, onRest: () => {},
  calendar: lookCalendar({ events: [event('earnings', 'ZZZ', '2026-12-30')], source: 'live' }),
  reader: { place: 'account', mode: 'supabase', signals: [], maxPositionPct: 25 }, ...over,
});

beforeEach(() => {
  installMemoryStorage();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-24T00:00:00Z') });
  at.wait = false;
  at.closes = { ...Object.fromEntries(book.map((row) => [row.symbol, month(100, 100)])), 'BHP.AX': month(100, 92) };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Needs a look on Portfolio', () => {
  it('says the fact with its day, opens that holding, and has no Not now', async () => {
    render(<NeedsALookCard {...props()} />);
    expect(await screen.findByText('BHP.AX is down 8.0% over a month')).toBeTruthy();
    expect(screen.getByText('To Wed 23 Dec')).toBeTruthy();
    // It shows "Open", and says which holding aloud.
    const open = screen.getByRole('link', { name: 'Open BHP.AX' });
    expect(open.getAttribute('href')).toBe('/tickers/BHP.AX');
    expect(open.querySelector('.sr-only')?.textContent).toBe('BHP.AX');
    expect(screen.queryByRole('button', { name: /Not now/ })).toBeNull();
  });

  it('opens the holding on this page on a phone, and the list for one with no page', async () => {
    const onOpen = vi.fn();
    const { unmount } = render(<NeedsALookCard {...props({ onOpen })} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open BHP.AX' }));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ symbol: 'BHP.AX' }));
    unmount();
    const onRest = vi.fn();
    render(<NeedsALookCard {...props({ onRest, hrefOf: () => undefined })} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open BHP.AX' }));
    expect(onRest).toHaveBeenCalled();
  });

  it('says nothing about the holdings while the prices are read', () => {
    at.wait = true;
    const { container } = render(<NeedsALookCard {...props()} />);
    expect(container.querySelector('[aria-busy]')).toBeTruthy();
    expect(container.textContent).toBe("Needs a lookReading the month's prices");
  });

  it('says in words that it is reading, with no bar standing in for them', () => {
    at.wait = true;
    const { container } = render(<NeedsALookCard {...props()} />);
    expect(screen.getByText("Reading the month's prices").closest('.sr-only')).toBeNull();
    expect(container.querySelector('[data-skeleton]')).toBeNull();
  });

  describe('the room it holds while it reads', () => {
    const room = (container: HTMLElement) => container.querySelector<HTMLElement>('[data-look-room]')!.style.minHeight;
    /** Reads the holdings once at this width, with the answer this tall, then starts a second read that waits. */
    const readThenWait = async (height: number, again: Partial<ComponentProps<typeof NeedsALookCard>> = {}, width = 320) => {
      tall.mockReturnValue(height);
      const first = render(<NeedsALookCard {...props()} />);
      await screen.findByText('BHP.AX is down 8.0% over a month');
      first.unmount();
      at.wait = true;
      window.innerWidth = width;
      return render(<NeedsALookCard {...props(again)} />).container;
    };
    const tall = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get');
    beforeEach(() => {
      window.sessionStorage.clear();
      window.innerWidth = 320;
    });

    it('takes no room it has no reason for the first time these holdings are read', () => {
      at.wait = true;
      const { container } = render(<NeedsALookCard {...props()} />);
      expect(room(container)).toBe('');
    });

    it('takes the height its answer had last time, from the start, so the page under it holds still', async () => {
      expect(room(await readThenWait(212))).toBe('212px');
    });

    it('holds no room for other holdings, or at another width', async () => {
      expect(room(await readThenWait(212, { holdings: book.slice(0, 2) }))).toBe('');
      cleanup();
      at.wait = false;
      expect(room(await readThenWait(212, {}, 430))).toBe('');
    });

    it('lets go of the room once the answer is drawn', async () => {
      tall.mockReturnValue(212);
      const { container } = render(<NeedsALookCard {...props()} />);
      await screen.findByText('BHP.AX is down 8.0% over a month');
      expect(room(container)).toBe('');
    });
  });

  it('prices that could not be read are said, and never "nothing"', async () => {
    at.closes = null;
    const { container } = render(<NeedsALookCard {...props()} />);
    expect(await screen.findByText("The month's prices could not be read.")).toBeTruthy();
    expect(container.textContent).not.toContain('No holding is past a limit');
  });
});

describe('the calendar the page hands over', () => {
  it('keeps the results dates; with none it still says it was read, and a failed read says that', () => {
    const rate = event('macro', null, '2026-12-29');
    expect(lookCalendar({ events: [rate, event('earnings', 'BHP.AX', '2026-12-30')], source: 'live' }).events.map((row) => row.ticker)).toEqual(['BHP.AX']);
    expect(lookCalendar({ events: [rate], source: 'live' })).toEqual({ events: [rate], calendarSource: 'live', calendarUnavailable: false });
    expect(lookCalendar(null)).toEqual({ events: [], calendarSource: 'sample', calendarUnavailable: true });
  });
});
