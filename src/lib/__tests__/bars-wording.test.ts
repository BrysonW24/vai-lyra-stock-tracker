/** "Hourly" and "1H" are said only where they are true: the account scan stores hourly bars for alerts; the score shown is on daily bars. */
import { describe, expect, it } from 'vitest';
import { ACCOUNT_BARS_NOTE, scanTimeframe, scoreCadence } from '@/lib/format';
import { EDUCATION_MODULES } from '@/lib/education';

describe('which bars, per mode', () => {
  it('Solo is daily; an account names the bars its scan stores, from the run itself', () => {
    expect(scanTimeframe({ mode: 'solo', latestRun: { timeframe: '1h' } })).toBe('1D');
    expect(scanTimeframe({ mode: 'supabase', latestRun: { timeframe: '1h' } })).toBe('1H');
    expect(scanTimeframe({ mode: 'supabase', latestRun: { timeframe: '1d' } })).toBe('1D');
  });
  it('the account sentence names both and the Solo cadence names no hourly scan', () => {
    expect(ACCOUNT_BARS_NOTE).toMatch(/hourly scan/);
    expect(ACCOUNT_BARS_NOTE).toMatch(/daily bars/);
    expect(scoreCadence(true)).not.toMatch(/hour/i);
    expect(scoreCadence(false)).toMatch(/daily bars/);
  });
  it('the lessons do not say Lyra scores on the hourly candle', () => {
    const text = JSON.stringify(EDUCATION_MODULES);
    expect(text).not.toMatch(/scores on the hourly candle/);
    expect(text).not.toMatch(/evaluates, and alerts on closed hourly candles/);
  });
});
