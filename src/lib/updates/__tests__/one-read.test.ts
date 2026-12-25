import { describe, expect, it, vi } from 'vitest';
import type { SignalRow } from '@/types/scanner';
import { readNameLines } from '../name-lines';
import { pulseLines, setupRisk, shortGroup } from '../pulse';
import { namesCount, NAMES_SHOWN, quotesFor, yourNames, type NameQuote } from '../your-names';

const groups = [{ name: 'Semiconductors', mean: 3.4 }, { name: 'Payments', mean: 1.1 }, { name: 'Cloud and data', mean: -4.3 }];

describe('the pulse line', () => {
  it('says which way most names went, then the group that led that way', () => {
    expect(pulseLines({ up: 26, down: 35, flat: 3, groups })).toEqual(['More fell than rose.', 'Cloud led lower.']);
    expect(pulseLines({ up: 41, down: 20, flat: 3, groups })).toEqual(['More rose than fell.', 'Chips led higher.']);
  });

  it('names no group when the group at that end went the other way, or there is none', () => {
    const allUp = [{ name: 'Semiconductors', mean: 3.4 }, { name: 'Payments', mean: 0.2 }];
    expect(pulseLines({ up: 10, down: 30, flat: 0, groups: allUp })).toEqual(['More fell than rose.']);
    expect(pulseLines({ up: 30, down: 10, flat: 0, groups: [] })).toEqual(['More rose than fell.']);
  });

  it('does not say a group led when its average is inside the flat band, where its bar reads 0.0%', () => {
    expect(pulseLines({ up: 30, down: 10, flat: 0, groups: [{ name: 'Semiconductors', mean: 0.03 }, { name: 'Payments', mean: -0.2 }] })).toEqual(['More rose than fell.']);
    expect(pulseLines({ up: 10, down: 30, flat: 0, groups: [{ name: 'Semiconductors', mean: 0.4 }, { name: 'Payments', mean: -0.04 }] })).toEqual(['More fell than rose.']);
    // The edge of the band belongs to up and down, as in the counts.
    expect(pulseLines({ up: 30, down: 10, flat: 0, groups: [{ name: 'Semiconductors', mean: 0.05 }] })).toEqual(['More rose than fell.', 'Chips led higher.']);
  });

  it('says so when as many rose as fell, and says nothing with no names', () => {
    expect(pulseLines({ up: 12, down: 12, flat: 4, groups })).toEqual(['As many rose as fell.']);
    expect(pulseLines({ up: 0, down: 0, flat: 0, groups })).toEqual([]);
  });

  it('shortens only the two groups the phone design shortens', () => {
    expect([shortGroup('Semiconductors'), shortGroup('Cloud and data'), shortGroup('Software')]).toEqual(['Chips', 'Cloud', 'Software']);
  });
});

describe('what could go wrong beside a setup', () => {
  const day = (date: string, close: number | null) => ({ day: date, close });

  it('says how far the name is already up over its closes', () => {
    expect(setupRisk([day('2026-11-11', 64), day('2026-11-27', 60), day('2026-12-11', 71.04)])).toEqual({
      fact: 'Already up 11% in 30 days',
      from: 'Daily closes, Wed 11 Nov to Fri 11 Dec',
    });
  });

  it('gives the largest fall in those closes when the name is not up, whatever its size', () => {
    expect(setupRisk([day('2026-11-11', 100), day('2026-11-18', 110), day('2026-12-02', 88), day('2026-12-11', 95)]).fact).toBe('Fell 20% between Wed 18 Nov and Wed 2 Dec');
    expect(setupRisk([day('2026-12-01', 50), day('2026-12-11', 50)]).fact).toBe('No fall in its last 10 days of closes');
  });

  it('says it could not check when the closes were not read, and skips a day with no close', () => {
    const none = { fact: 'Lyra could not check what could go wrong', from: 'Its past prices could not be read just now' };
    expect(setupRisk(null)).toEqual(none);
    expect(setupRisk([])).toEqual(none);
    expect(setupRisk([day('2026-12-10', null), day('2026-12-11', 71)])).toEqual(none);
    expect(setupRisk([day('2026-12-01', 50), day('2026-12-08', null), day('2026-12-11', 55)]).fact).toBe('Already up 10% in 10 days');
  });
});

describe('your names', () => {
  const quote = (move: number | null): NameQuote => ({ company: 'Co', price: 'US$1.00', move, moveText: move === null ? 'Move not read' : `${move}%` });
  const quotes = { AVGO: quote(8.7), ADBE: quote(0.6), CRWV: quote(-7.2), TXN: quote(null), MU: quote(3), NVDA: quote(-2), AMD: quote(1) };

  it('lists the largest moves first, a held name as held, and counts every name once', () => {
    const { rows, total } = yourNames(['avgo', 'CRWV'], ['ADBE', 'AVGO', 'ZZZZ'], quotes);
    expect(rows.map((row) => [row.symbol, row.held])).toEqual([['AVGO', true], ['CRWV', true], ['ADBE', false]]);
    // ZZZZ is not priced by the scan: counted, not listed.
    expect(total).toBe(4);
    expect(namesCount(rows)).toBe('2 up · 1 down');
  });

  it('counts a move inside the flat band as neither up nor down', () => {
    expect(namesCount([{ move: 0.02 }, { move: -0.04 }, { move: 0.05 }, { move: -0.05 }, { move: null }])).toBe('1 up · 1 down');
  });

  it('draws five rows at most, a name whose move was not read last', () => {
    const { rows, total } = yourNames(Object.keys(quotes), [], quotes);
    expect(rows).toHaveLength(NAMES_SHOWN);
    expect(rows.map((row) => row.symbol)).toEqual(['AVGO', 'CRWV', 'MU', 'NVDA', 'AMD']);
    expect(total).toBe(7);
    expect(yourNames(['TXN'], [], quotes).rows[0]?.moveText).toBe('Move not read');
  });

  it('has no rows and no names for an empty book', () => {
    expect(yourNames([], [], quotes)).toEqual({ rows: [], total: 0 });
  });

  it('takes each quote from the scan: its price, and a move that was not read is never nought', () => {
    const signals = [
      { symbol: 'AVGO', companyName: 'Broadcom', close: 412.3, priceChange1d: 8.7, priceDay: '2026-12-23', priceFinal: true },
      { symbol: 'XYZ', companyName: 'XYZ', close: 10, priceChange1d: Number.NaN, priceDay: '2026-12-23', priceFinal: true },
    ] as unknown as SignalRow[];
    const read = quotesFor({ signals, mode: 'supabase' });
    expect(read.AVGO?.company).toBe('Broadcom');
    expect(read.AVGO?.price).toContain('412.30');
    expect(read.AVGO?.move).toBe(8.7);
    expect(read.AVGO?.moveText.startsWith('+8.7% ')).toBe(true);
    // A company with no name of its own is not printed twice.
    expect(read.XYZ).toMatchObject({ company: '', move: null, moveText: 'Move not read' });
    expect(Object.keys(quotesFor({ signals, mode: 'supabase' }, ['xyz']))).toEqual(['XYZ']);
  });

  it('prints a move only with the day it is from: with no day the row says so and counts as neither up nor down', () => {
    const signals = [
      { symbol: 'AVGO', companyName: 'Broadcom', close: 412.3, priceChange1d: 8.7, priceDay: '2026-12-23', priceFinal: true },
      { symbol: 'TXN', companyName: 'Texas Instruments', close: 180, priceChange1d: -2.4 },
    ] as unknown as SignalRow[];
    const read = quotesFor({ signals, mode: 'supabase' });
    expect(read.AVGO?.moveText).toMatch(/^\+8\.7% on /);
    // No day came with this move, so no day is named and the figure is not printed.
    expect(read.TXN).toMatchObject({ move: null, moveText: 'Day not known' });
    expect(read.TXN?.moveText).not.toContain('last session');
    expect(namesCount(yourNames(['AVGO', 'TXN'], [], read).rows)).toBe('1 up · 0 down');
  });
});

describe('the closes behind the small lines', () => {
  const closes = [{ day: '2026-12-10', close: 1 }, { day: '2026-12-11', close: 2 }];

  it('reads each name, and leaves out one that cannot be read or throws', async () => {
    const read = vi.fn(async (symbol: string) => {
      if (symbol === 'BAD') throw new Error('network');
      return symbol === 'NONE' ? null : closes;
    });
    expect(await readNameLines(['AVGO', 'BAD', 'NONE'], 1_000, Date.parse('2026-12-12T00:00:00Z'), read)).toEqual({ AVGO: closes });
    expect(read).toHaveBeenCalledWith('AVGO', 30, Date.parse('2026-12-12T00:00:00Z'));
  });

  it('gives no lines past its limit, and asks for nothing with no names', async () => {
    const never = vi.fn(() => new Promise<null>(() => {}));
    expect(await readNameLines(['AVGO'], 20, Date.parse('2026-12-12T00:00:00Z'), never)).toEqual({});
    const read = vi.fn(async () => closes);
    expect(await readNameLines([], 20, Date.parse('2026-12-12T00:00:00Z'), read)).toEqual({});
    expect(read).not.toHaveBeenCalled();
  });
});
