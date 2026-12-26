/** The one rule for whether a company can be tried with pretend money: the server's, asked by every screen with the button. */
import { describe, expect, it } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import { whyNotTry } from '@/lib/trading/can-try';
import type { SignalRow } from '@/types/scanner';

// Boxing Day 2026, a Saturday, 9am in Sydney. New York's last finished session is Thursday 24 December, and so is Sydney's.
const NOW = new Date('2026-12-25T22:00:00Z');
const row = (over: Partial<SignalRow> = {}): SignalRow => ({ ...demoDashboardData.signals[0]!, symbol: 'NWR', close: 84.1, score: 80, sample: undefined, priceDay: '2026-12-24', ...over });
const why = (over: Partial<SignalRow> = {}, now = NOW) => whyNotTry(row(over), over.symbol ?? 'NWR', now);

describe('whether a company can be tried with pretend money', () => {
  it('can, on the last finished close, for a US and an Australian share, over a holiday weekend', () => {
    expect(why()).toBeNull();
    expect(why({ symbol: 'BHP.AX' })).toBeNull();
  });

  it('can when its day change is not known, as in a stored scan row', () => {
    expect(why({ priceChange1d: Number.NaN })).toBeNull();
  });

  it.each<[string, Partial<SignalRow>, string]>([
    ['no score', { score: Number.NaN }, 'it has no score'],
    ['no price', { close: Number.NaN }, 'Lyra has no price for it right now'],
    ['a currency Lyra cannot name', { symbol: 'VOD.L' }, "it trades in a currency Lyra can't name"],
    ['a price with no day', { priceDay: undefined, lastUpdated: '' }, "Lyra can't tell which day its price is from"],
    ['a price from before the last finished session', { priceDay: '2026-12-23' }, "Lyra's latest price for it is from 23 Dec"],
  ])('cannot with %s, and says why', (_what, over, because) => {
    expect(why(over)?.because).toBe(because);
  });

  it('cannot when Lyra has no scan of it', () => {
    expect(whyNotTry(undefined, 'NWR', NOW)).toMatchObject({ kind: 'no_scan', reason: 'Lyra has no scan for NWR yet, so there is no price to use.' });
  });

  it('turns late once the next session has finished, not while it is open', () => {
    expect(why({}, new Date('2026-12-28T20:00:00Z'))).toBeNull();
    expect(why({}, new Date('2026-12-28T21:30:00Z'))?.kind).toBe('late');
  });
});
