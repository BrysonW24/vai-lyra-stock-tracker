import { describe, expect, it } from 'vitest';
import { plainSignalText, plainStatus } from '@/lib/ai/plain-signal-words';

describe('no machine label reaches a reader (row 511)', () => {
  it('names every scan status in plain words', () => {
    expect(plainStatus('watchlist_setup')).toBe('watchlist setup');
    expect(plainStatus('strong_setup')).toBe('strong setup');
    expect(plainStatus('no_signal')).toBe('no signal');
  });

  it('rewrites a leaked label, quotes and all', () => {
    expect(plainSignalText('A score of 60 is a "watchlist_setup" and a buy-review.')).toBe('A score of 60 is a watchlist setup and a buy-review.');
    expect(plainSignalText('Status: strong_setup today, then no_signal.')).toBe('Status: strong setup today, then no signal.');
    expect(plainSignalText('Nothing to change here.')).toBe('Nothing to change here.');
  });
});
