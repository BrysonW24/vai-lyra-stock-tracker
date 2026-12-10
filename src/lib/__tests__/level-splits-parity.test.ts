/**
 * The web app and the scanner must read a typed level the same at the same instant. Both sides read
 * one table, tests/fixtures/level-split-parity.json: this file through `readLevel`, and
 * tests/test_level_splits.py through the scanner's `level_factor`. Before, the scanner took "today"
 * from the reader's date, so a split dated the 10th in New York was applied at 00:30 on the 10th in
 * Sydney by the Telegram, the digest and the morning guide, a day before this page applied it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import parity from '../../../tests/fixtures/level-split-parity.json';
import { readLevel, sessionToday, setDay } from '@/lib/level-splits';

interface ParityCase {
  name: string;
  symbol: string;
  level: number;
  setAt: string | null;
  now: string;
  splits: Array<[string, number]>;
  expected: number | null;
}

const cases = parity.cases as unknown as ParityCase[];

afterEach(() => vi.useRealTimers());

describe('a typed level, read by the web app from the shared table', () => {
  it('has cases to read', () => {
    expect(cases.length).toBeGreaterThanOrEqual(10);
  });

  it.each(cases.map((row) => [row.name, row] as const))('%s', (_name, row) => {
    // The clock is set to the instant and no day is passed in: readLevel works out the exchange day.
    vi.useFakeTimers();
    vi.setSystemTime(new Date(row.now));
    const history = { splits: row.splits.map(([date, factor]) => ({ date, factor, label: `${factor}-for-1` })) };
    const reading = readLevel(row.symbol, row.level, row.setAt, history);
    if (row.expected === null) {
      expect(reading.state).toBe('unchecked');
      expect(reading.level).toBeNull();
    } else {
      expect(reading.level).toBeCloseTo(row.expected, 6);
    }
  });

  it('takes its day from the exchange, not from the reader: 00:30 on the 10th in Sydney is the 8th session in New York', () => {
    expect(sessionToday('NVDA', Date.parse('2026-12-09T13:30:00Z'))).toBe('2026-12-08');
    expect(sessionToday('BHP.AX', Date.parse('2026-12-09T23:30:00Z'))).toBe('2026-12-10');
  });
});

describe('setDay with no symbol', () => {
  it('reads the stamp as New York, so a caller that passes only the stamp still compiles and still gets a day', () => {
    expect(setDay('2026-11-10T15:00:00+00:00')).toBe('2026-11-10');
    expect(setDay('2026-11-10T14:00:00+00:00')).toBe('2026-11-09');
    expect(setDay('2026-11-10T15:00:00+00:00')).toBe(setDay('2026-11-10T15:00:00+00:00', 'NVDA'));
    expect(setDay(null)).toBeNull();
  });
});
