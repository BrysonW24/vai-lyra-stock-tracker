import { describe, expect, it } from 'vitest';
import { plainSignalText, plainStatus } from '@/lib/ai/plain-signal-words';

describe('no machine label reaches a reader (row 511)', () => {
  it('names every scan status in plain words', () => {
    expect(plainStatus('watchlist_setup')).toBe('watchlist setup');
    expect(plainStatus('strong_setup')).toBe('strong setup');
    expect(plainStatus('no_signal')).toBe('no signal');
  });

  it('rewrites a leaked label, quotes and all', () => {
    expect(plainSignalText('A score of 60 is a "watchlist_setup" and its action is buy-review.')).toBe('A score of 60 is a watchlist setup and its action is add review.');
    expect(plainSignalText('Status: strong_setup today, then no_signal.')).toBe('Status: strong setup today, then no signal.');
    expect(plainSignalText('Nothing to change here.')).toBe('Nothing to change here.');
  });

  it('rewrites the action states, hyphenated or not, and leaves code and file names alone (V6-004)', () => {
    expect(plainSignalText('Its action is buy-review today.')).toBe('Its action is add review today.');
    expect(plainSignalText('State: buy_review.')).toBe('State: add review.');
    expect(plainSignalText('See scripts/buy-review-report.ts and the sell-review-log file.')).toBe('See scripts/buy-review-report.ts and the sell-review-log file.');
    expect(plainSignalText('Use the trim-review path in config.')).toBe('Use the trim review path in config.');
  });
});
