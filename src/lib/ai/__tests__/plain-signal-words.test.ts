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

  it('leaves code, paths and file names as written, and still rewrites the action states', () => {
    expect(plainSignalText('Run `no_signal_check` in my_script.py or src/lib/watchlist_setup.ts, call do_thing(x).')).toBe('Run `no_signal_check` in my_script.py or src/lib/watchlist_setup.ts, call do_thing(x).');
    expect(plainSignalText('Its action is buy_review, not trim-review or sell_review.')).toBe('Its action is add review, not trim review or exit review.');
  });
});

import { dayInZone } from '@/lib/ai/card-grounding';

describe('a stored time is told as the reader\'s day (row 511)', () => {
  it('a 11pm UTC candle is already the next day in Sydney', () => {
    expect(dayInZone('2026-12-10T23:00:00Z', 'Australia/Sydney')).toBe('Fri, 11 Dec');
    expect(dayInZone('2026-12-10T23:00:00Z', 'America/New_York')).toBe('Thu, 10 Dec');
  });
});
