/**
 * A period the agency left out must never be passed off as the one before. The ABS publishes a
 * missing reading as null and the parser drops it, so the row "before" the latest can be two
 * periods back. Each line that compares the two names the earlier period when they are not neighbours.
 * The replies here are made up, in the shape the ABS answers in.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { resetCacheForTests } from '@/lib/cache';
import type { FetchImpl } from '../abs';
import { earlierPeriod, gapPeriod, periodsApart } from '../period';
import { readEconomy } from '../read';
import { getEconomySnapshot } from '../snapshot';
import { indicator } from './fixtures';

const noSleep = async () => {};

function absReply(points: [string, number | null][]) {
  return {
    data: {
      structures: [{ dimensions: { observation: [{ id: 'TIME_PERIOD', values: points.map(([p]) => ({ id: p })) }] } }],
      dataSets: [{ observations: Object.fromEntries(points.map(([, v], i) => [`${i}`, [v]])) }],
    },
  };
}

function router(routes: Record<string, unknown>): FetchImpl {
  return async (url) => {
    const hit = Object.keys(routes).find((k) => url.includes(k));
    if (!hit) return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
    return { ok: true, status: 200, json: async () => routes[hit], text: async () => '' };
  };
}

const TRIMMED = '3.999902.20.50.M';
const prices = async (points: [string, number | null][]) => {
  const snapshot = await getEconomySnapshot({ fetchImpl: router({ [TRIMMED]: absReply(points) }), sleep: noSleep, useCache: false });
  const core = snapshot.indicators.find((i) => i.id === 'cpiTrimmed')!;
  return { core, answer: readEconomy(snapshot.indicators).questions.find((q) => q.id === 'prices')!.answer };
};

describe('steps between two periods', () => {
  it('counts quarters and months, across a year end', () => {
    expect(periodsApart('2026-08', '2026-09')).toBe(1);
    expect(periodsApart('2025-12', '2026-01')).toBe(1);
    expect(periodsApart('2026-07', '2026-09')).toBe(2);
    expect(periodsApart('2025-Q4', '2026-Q1')).toBe(1);
    expect(periodsApart('2025-Q4', '2026-Q2')).toBe(2);
  });

  it('claims nothing for a daily row or two different frequencies', () => {
    expect(periodsApart('2026-12-16', '2026-12-17')).toBeNull();
    expect(periodsApart('2026-Q2', '2026-09')).toBeNull();
    expect(periodsApart('', '2026-09')).toBeNull();
  });

  it('names the earlier period only when it is not the one just before', () => {
    const run = (periods: string[]) => ({ period: periods[periods.length - 1], history: periods.map((period) => ({ period, value: 1 })) });
    expect(earlierPeriod(run(['2026-08', '2026-09']))).toBe('2026-08');
    expect(gapPeriod(run(['2026-08', '2026-09']))).toBe('');
    expect(gapPeriod(run(['2026-07', '2026-09']))).toBe('2026-07');
    expect(gapPeriod(run(['2025-Q4', '2026-Q2']))).toBe('2025-Q4');
    expect(gapPeriod(run(['2026-09']))).toBe('');
    // A daily series has no fixed step (weekends, holidays), so no gap is claimed.
    expect(gapPeriod(run(['2026-12-11', '2026-12-14']))).toBe('');
  });
});

describe('underlying inflation, from the reply to the sentence', () => {
  beforeEach(() => resetCacheForTests());

  it('a clean run names the month before', async () => {
    const { core, answer } = await prices([['2026-07', 3.3], ['2026-08', 3.5], ['2026-09', 3.6]]);
    expect(core.previous).toBe(3.5);
    expect(answer).toContain('Underlying inflation is 3.6% over the year to September 2026');
    expect(answer).toContain('and rising (3.5% in August)');
  });

  it('a month published as null: the earlier figure is named by its own month, never "the month before"', async () => {
    const { core, answer } = await prices([['2026-07', 3.3], ['2026-08', null], ['2026-09', 3.6]]);
    expect(core.previous).toBe(3.3);
    expect(gapPeriod(core)).toBe('2026-07');
    expect(answer).toContain('and rising (3.3% in July)');
    expect(answer).not.toContain('the month before');
    expect(answer).not.toContain('August');
  });

  it('a month missing from the reply altogether reads the same way', async () => {
    const { answer } = await prices([['2026-06', 3.9], ['2026-07', 3.8], ['2026-09', 3.6]]);
    expect(answer).toContain('and easing (3.8% in July)');
  });
});

describe('the cash rate sentence', () => {
  const cash = (history: { period: string; value: number }[]) => {
    const latest = history[history.length - 1];
    const before = history[history.length - 2];
    const direction = latest.value > before.value ? 'up' : latest.value < before.value ? 'down' : 'flat';
    return readEconomy([
      indicator('cpiTrimmed', { value: 3.6, previous: 3.5, period: '2026-09', direction: 'up' }),
      indicator('cashRate', { value: latest.value, previous: before.value, period: latest.period, direction, agency: 'RBA', history }),
    ]).questions.find((q) => q.id === 'prices')!.answer;
  };

  it('is unchanged in words when the two months are neighbours', () => {
    expect(cash([{ period: '2026-09', value: 4.36 }, { period: '2026-10', value: 4.6 }])).toContain('averaged 4.60% in October 2026, up from 4.36%.');
  });

  it('names the earlier month across a gap, whichever way it moved', () => {
    expect(cash([{ period: '2026-08', value: 4.36 }, { period: '2026-10', value: 4.6 }])).toContain('up from 4.36% in August 2026.');
    expect(cash([{ period: '2026-08', value: 4.85 }, { period: '2026-10', value: 4.6 }])).toContain('down from 4.85% in August 2026.');
    expect(cash([{ period: '2026-08', value: 4.6 }, { period: '2026-10', value: 4.6 }])).toContain('unchanged from August 2026.');
  });
});
