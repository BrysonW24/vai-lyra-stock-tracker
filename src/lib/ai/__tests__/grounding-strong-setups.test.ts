/** Chat and Updates list the same strong setups (row 560): a strong name that is not "prime" is still named. */
import { describe, expect, it } from 'vitest';
import { buildGrounding } from '../chat-context';
import { demoDashboardData } from '@/lib/demo-data';
import { strongSetups } from '@/lib/strong-setups';
import type { SignalRow } from '@/types/scanner';

const NOW = new Date('2026-12-11T00:30:00Z');
const row = (symbol: string, status: SignalRow['status'], score: number): SignalRow => ({ ...demoDashboardData.signals[0]!, symbol, status, score, rsi: 60, rsiDelta: -1, histDelta: -1, scoreDelta: 0 });

describe('the chat names every strong setup', () => {
  it('lists two strong setups even when only one is prime', () => {
    const signals = [row('MSFT', 'strong_setup', 80), row('SWKS', 'strong_setup', 58), row('AAPL', 'neutral' as SignalRow['status'], 40)];
    const text = buildGrounding({ ...demoDashboardData, signals, portfolio: [], watchlist: [] }, NOW);
    expect(text).toContain('STRONG SETUPS (2');
    expect(text).toMatch(/MSFT score 80, SWKS score 58/);
    expect(text).not.toMatch(/STRONG SETUPS[^\n]*AAPL/);
  });

  it('says none rather than staying silent when there are none, and the helper is the status alone', () => {
    const text = buildGrounding({ ...demoDashboardData, signals: [row('AAPL', 'neutral' as SignalRow['status'], 40)], portfolio: [], watchlist: [] }, NOW);
    expect(text).toContain('STRONG SETUPS: none on the scan right now.');
    expect(strongSetups([{ s: 'strong_setup' }, { s: 'watchlist_setup' }, { s: null }], (r) => r.s)).toEqual([{ s: 'strong_setup' }]);
  });
});
