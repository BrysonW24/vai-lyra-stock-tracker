import { beforeEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLE_CLOSES } from '@/components/radar/up-the-list-example';
import { spanWords, upTheList } from '@/lib/market/up-the-list';
import { readUpTheList } from '@/lib/market/up-the-list-read';
import type { SignalRow } from '@/types/scanner';

const history = vi.hoisted(() => vi.fn());
vi.mock('@/lib/live-signals', () => ({ buildScoreHistory: history }));
beforeEach(() => void history.mockReset());

const DAYS = ['2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22', '2026-12-23'];
/** Ten names scored 90, 89, 88 ... on every day. */
const still = () => [...'ABCDEFGHIJ'].map((symbol, i) => ({ symbol, days: DAYS.map((day) => ({ day, score: 90 - i })) }));
const named = (list: ReturnType<typeof upTheList>, symbol: string) => list!.names.find((name) => name.symbol === symbol)!;

describe('the top eight over five closes', () => {
  it("answers the drawing's own five closes as it does", () => {
    const list = upTheList(EXAMPLE_CLOSES)!;
    expect(list.answer).toEqual(['NVDA climbed from third to first.', 'ADBE is new since Monday.']);
    expect([list.climbed, list.joined]).toEqual(['third to first', 'new on Mon']);
    expect(named(list, 'NVDA')).toEqual({ symbol: 'NVDA', places: [3, 2, 2, 1, 1], score: 88, part: 'climbed' });
    expect(named(list, 'ADBE')).toEqual({ symbol: 'ADBE', places: [null, null, 8, 5, 5], score: 79, part: 'new' });
    expect(named(list, 'ORCL')).toEqual({ symbol: 'ORCL', places: [8, 8, null, null, null], score: null, part: 'other' });
    expect(list.label).toContain('1 NVDA 88, 2 AVGO 86');
    expect(list.label).toContain('ORCL left after Friday.');
  });

  it('says so when nothing moved, and puts level names in ticker order as the list does', () => {
    const level = still().map((name) => ({ ...name, days: name.days.map((one) => ({ ...one, score: 50 })) })).reverse();
    const list = upTheList(level)!;
    expect(list.answer).toEqual(['The same eight names, in the same order, as Thu 17 Dec.']);
    expect(list.names.map((name) => name.symbol)).toEqual([...'ABCDEFGH']);
  });

  it('dates a name that left and came back from the day it came back', () => {
    const scores = still();
    scores[8]!.days = [40, 95, 40, 95, 95].map((score, i) => ({ day: DAYS[i]!, score }));
    expect(upTheList(scores)!.answer).toContain('I is new since Tuesday.');
  });

  it('leaves out a name with a close missing, so it never looks as if it left', () => {
    const scores = still();
    scores[0]!.days.splice(4, 1);
    const list = upTheList(scores)!;
    expect(list.leftOut).toEqual(['A']);
    expect(list.names.map((name) => name.symbol)).not.toContain('A');
    expect(list.answer).toEqual(['The same eight names, in the same order, as Thu 17 Dec.']);
  });

  it('is not drawn from too few names or too few closes', () => {
    const scores = still();
    for (const at of [0, 1, 2]) scores[at]!.days = [];
    expect(upTheList(scores)).toBeNull();
    expect(upTheList(still().map((name) => ({ ...name, days: name.days.slice(1) })))).toBeNull();
    expect(upTheList([])).toBeNull();
  });

  it('takes a close only when most of the names have it', () => {
    const scores = still();
    scores[0]!.days.push({ day: '2026-12-24', score: 90 });
    expect(upTheList(scores)!.days).toEqual(DAYS);
  });

  it('names both months when the closes cross one', () => {
    expect(spanWords(DAYS)).toBe('17 to 23 Dec');
    expect(spanWords(DAYS, true)).toBe('Thu 17 to Wed 23 Dec');
    expect(spanWords(['2026-12-30', '2027-01-06'])).toBe('30 Dec to 6 Jan');
  });
});

describe('reading it', () => {
  const rows = (scoredOn: 'daily' | undefined) => still().map(({ symbol }) => ({ symbol, scoredOn }) as SignalRow);

  it('scores each daily name from its own closes', async () => {
    history.mockImplementation(async (symbol: string) => still().find((name) => name.symbol === symbol)!.days);
    expect((await readUpTheList(rows('daily')))!.names).toHaveLength(8);
  });

  it('never ranks an hourly scan beside daily scores, and a read that fails leaves its name out', async () => {
    expect(await readUpTheList(rows(undefined))).toBeNull();
    expect(history).not.toHaveBeenCalled();
    history.mockImplementation(async (symbol: string) => {
      if (symbol === 'A') throw new Error('no answer');
      return still().find((name) => name.symbol === symbol)!.days;
    });
    expect((await readUpTheList(rows('daily')))!.leftOut).toEqual(['A']);
  });
});
