import { describe, expect, it } from 'vitest';
import { countedHistory, formatMeasuredOutcome, historyShort, historyWords, type SignalHistory } from '../outcomes';

describe('how past signals turned out, in words', () => {
  const cases: Array<[SignalHistory, string, string]> = [
    [countedHistory(0, 0), 'No past signal like this has a 20-day result yet', 'None yet'],
    [countedHistory(1, 1), 'The one past signal like this rose above costs after 20 trading days', '1 of 1 rose'],
    [countedHistory(1, 0), 'The one past signal like this did not rise above costs after 20 trading days', '0 of 1 rose'],
    [countedHistory(6, 4), '4 of 6 past signals like this rose above costs after 20 trading days', '4 of 6 rose'],
    [countedHistory(1587, 803), '803 of 1,587 past signals like this rose above costs after 20 trading days', '803 of 1,587 rose'],
    [{ state: 'unread' }, 'Lyra could not read how past signals like this turned out', 'Could not be read'],
    [{ state: 'not_kept' }, 'Solo keeps no past results', 'Not kept in Solo'],
  ];
  it.each(cases)('%j', (history, words, short) => {
    expect(historyWords(history)).toBe(words);
    expect(historyShort(history)).toBe(short);
    expect(words + short).not.toContain('%');
  });

  it('a failed read never reads as nought or as none', () => {
    expect(historyWords({ state: 'unread' }) + historyShort({ state: 'unread' })).not.toMatch(/\b0\b|\bnone\b|\bno past\b/i);
  });

  it('the full sentence names the median, never a bare "returned"', () => {
    const text = formatMeasuredOutcome({ count: 25, median: 1.2, mean: 0.8, winRatePct: 56, newestNote: '', caveat: '' });
    expect(text).toContain('median 20-day return');
    expect(text).not.toMatch(/returned/);
  });
});
