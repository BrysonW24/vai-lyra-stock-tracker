import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyRates } from '@/lib/market/aud-per-usd';

const bank = vi.hoisted(() => ({ rates: null as DailyRates | null, fails: false }));
vi.mock('@/lib/market/aud-per-usd-read', () => ({
  readAudPerUsd: async () => {
    if (bank.fails) throw new Error('the bank did not answer');
    return bank.rates;
  },
}));

import { dollarLine } from '@/lib/trading/paper-dollar';

/** A rate for every weekday from 1 June to 23 Dec 2026, rising a little each day. */
function weekdays(): DailyRates {
  const dates: string[] = [];
  const audPerUsd: number[] = [];
  for (let at = Date.parse('2026-06-01T00:00:00Z'); at <= Date.parse('2026-12-23T00:00:00Z'); at += 86_400_000) {
    const day = new Date(at);
    if (day.getUTCDay() === 0 || day.getUTCDay() === 6) continue;
    dates.push(day.toISOString().slice(0, 10));
    audPerUsd.push(1.4 + dates.length / 1000);
  }
  return { dates, audPerUsd, source: 'European Central Bank', readOn: '2026-12-24' };
}

describe('three months of the dollar for the pretend-trade sheet', () => {
  const NOW = new Date('2026-12-24T02:00:00Z');
  beforeEach(() => {
    bank.rates = weekdays();
    bank.fails = false;
  });

  it('is the last three months of days the bank published, oldest first, with the bank named', async () => {
    const line = await dollarLine(NOW);
    if (!line.ok) throw new Error('no line');
    // 92 days before 24 Dec is 23 Sep, a Wednesday, so that is the first day.
    expect(line.days[0]).toBe('2026-09-23');
    expect(line.days.at(-1)).toBe('2026-12-23');
    expect(line.days).toHaveLength(line.audPerUsd.length);
    expect(line.days).toEqual([...line.days].sort());
    expect(line.source).toBe('European Central Bank');
    expect(line.worked).toBe('Worked out by Lyra from euro rates');
  });

  it('is no line, and no made-up one, when the bank cannot be read', async () => {
    bank.rates = null;
    expect(await dollarLine(NOW)).toEqual({ ok: false });
    bank.fails = true;
    expect(await dollarLine(NOW)).toEqual({ ok: false });
  });

  it('is no line from a single day', async () => {
    bank.rates = { dates: ['2026-12-23'], audPerUsd: [1.5385], source: 'European Central Bank', readOn: '2026-12-24' };
    expect(await dollarLine(NOW)).toEqual({ ok: false });
  });
});
