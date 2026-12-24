/** One name's move for one day: a figure with where its day comes from, or not known. Not known is never 0.00%. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dayMove } from '@/lib/day-move';
import { moveDayWords } from '@/lib/home-words';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';

// A closed session goes by its weekday for a week and by its date after that, so these days are read soon after.
beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-12-25T02:00:00Z'), toFake: ['Date'] }));
afterEach(() => void vi.useRealTimers());

const scanned = (more: Partial<SignalRow>): SignalRow => ({ ...demoDashboardData.signals[0]!, symbol: 'NVDA', sample: false, priceDay: '2026-12-23', priceFinal: true, ...more });

describe("one name's move for one day", () => {
  it("takes the scan's own move first, dated by the scan's session", () => {
    const signal = scanned({ priceChange1d: 2.5 });
    const move = dayMove('NVDA', { signal, quote: { changePercent: -9, asOf: '2026-12-24T15:00:00Z' }, holding: { dayChangePct: -8 } });
    expect(move?.pct).toBe(2.5);
    expect(moveDayWords([move!.day])).toBe('on Wednesday');
  });

  it('counts a stored flat day as a move of zero', () => {
    expect(dayMove('NVDA', { signal: scanned({ priceChange1d: 0 }) })?.pct).toBe(0);
  });

  it('reads the quote instead when the scan has no move for the name', () => {
    const signal = scanned({ priceChange1d: Number.NaN });
    expect(dayMove('NVDA', { signal })).toBeNull();
    const move = dayMove('NVDA', { signal, quote: { changePercent: 1.2, asOf: '2026-12-24T21:00:00Z' } });
    expect(move?.pct).toBe(1.2);
    // The day is the quote's own, not the scan's.
    expect(moveDayWords([move!.day])).toBe('on Thursday');
  });

  it('gives a watched name the scan does not cover the move on its quote, and none when the quote has none', () => {
    expect(dayMove('VAS.AX', { quote: { changePercent: -2.4 } })?.pct).toBe(-2.4);
    expect(dayMove('VAS.AX', { quote: undefined })).toBeNull();
  });

  it("reads this device's quote before the move the server's quote carried, each under its own day", () => {
    const holding = { dayChangePct: 0.4, priceSessionDate: '2026-12-24' };
    expect(dayMove('BHP.AX', { quote: { changePercent: 1, sessionDate: '2026-12-23' }, holding })).toEqual({ pct: 1, day: { symbol: 'BHP.AX', sessionDate: '2026-12-23', asOf: undefined } });
    expect(dayMove('BHP.AX', { quote: { changePercent: null }, holding })).toEqual({ pct: 0.4, day: { symbol: 'BHP.AX', sessionDate: '2026-12-24', asOf: undefined } });
  });

  it.each([
    ['nothing was read', {}],
    ['the quote carries no change', { quote: { changePercent: null }, holding: { dayChangePct: null } }],
    ['the figure is not a number', { quote: { changePercent: Number.NaN } }],
    ['the figure would mean a price of nothing', { holding: { dayChangePct: -100 } }],
    ['the only signal is a sample', { signal: scanned({ sample: true, priceChange1d: 3 }) }],
  ])('is not known when %s', (_, from) => {
    expect(dayMove('NVDA', from)).toBeNull();
  });

  it("does not fall back to a quote when the scan's own figure is impossible", () => {
    expect(dayMove('NVDA', { signal: scanned({ priceChange1d: -100 }), quote: { changePercent: 1 } })).toBeNull();
  });
});
