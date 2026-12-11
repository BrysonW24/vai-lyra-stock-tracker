// @vitest-environment jsdom
/** Row 544: the Home tile, the Near tile and the Prime Setups card count "closing in" from one function. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DashboardData, SignalRow } from '@/types/scanner';

vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => false, createSupabaseBrowserClient: () => null }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(), useRouter: () => ({ push: () => undefined }) }));

import { MetricStrip } from '@/components/MetricStrip';
import { PrimeSetupsBoard } from '@/components/PrimeSetupsBoard';
import { derivePrimeSetups, risingNote } from '@/lib/prime-setups';
import { StatusBadge } from '@/components/StatusBadge';

afterEach(cleanup);

const base = {
  companyName: 'Co', close: 100, rsi: 50, rsiDelta: 0, macdHistogram: 0.1, histDelta: 0, score: 40, scoreDelta: 0,
  priceChange1d: 0, volumeRatio: 0.5, status: 'no_signal', actionState: 'hold', lastUpdated: '2026-12-10T09:00:00.000Z',
};
const row = (o: Partial<SignalRow>) => ({ ...base, ...o }) as unknown as SignalRow;
// A: oversold turn with status no_signal (the engine's early-turn rule). B: rising mid score. C: a watchlist-status row that is NOT gaining.
const A = row({ symbol: 'AAA', rsi: 40, rsiDelta: 2, histDelta: 0.3, scoreDelta: 3 });
const B = row({ symbol: 'BBB', score: 62, scoreDelta: 9, volumeRatio: 1.4, histDelta: 0.2 });
const C = row({ symbol: 'CCC', status: 'watchlist_setup', scoreDelta: -2 });
const data = {
  mode: 'supabase', portfolio: [], watchlist: [], signals: [A, B, C],
  latestRun: { timeframe: '1h', finishedAt: '2026-12-10T09:00:00Z', status: 'success', tickersScanned: 3 },
} as unknown as DashboardData;

describe('closing in: one definition', () => {
  it('the tile count, the Near tile and the card list all follow derivePrimeSetups', () => {
    const { approaching, closingInTotal } = derivePrimeSetups(data.signals);
    const names = approaching.map((x) => x.signal.symbol);
    expect(closingInTotal).toBe(names.length);
    // C is a watchlist row that is not gaining: not closing in, so none of the three counts it.
    expect(names).not.toContain('CCC');
    const strip = render(<MetricStrip data={data} />).container.textContent ?? '';
    expect(strip).toContain(`${closingInTotal} closing in`);
    expect(strip).toContain(names[0]);
    expect(strip).not.toContain('None rising');
    cleanup();
    const card = render(<PrimeSetupsBoard signals={data.signals} />).container.textContent ?? '';
    for (const name of names) expect(card).toContain(name);
    expect(card).not.toContain('CCC');
  });

  it('with nothing closing in, the tile says 0 and the Top riser tile says none rising', () => {
    const quiet = { ...data, signals: [C] } as DashboardData;
    const strip = render(<MetricStrip data={quiet} />).container.textContent ?? '';
    expect(strip).toContain('0 closing in');
    expect(strip).toContain('None rising');
  });
});

describe('the Top riser tile and the No Signal wording', () => {
  it('a name outside the reader\'s book (empty watchlist and portfolio) can be the Top riser, and the tile is named for what it is', () => {
    const strip = render(<MetricStrip data={data} />).container.textContent ?? '';
    expect(data.watchlist).toHaveLength(0);
    expect(strip).toContain('Top riser');
  });

  it('one helper: the card row and the status badge both explain a No Signal name that is closing in', () => {
    // AAA is no_signal and closing in (oversold turn); CCC is a watchlist row that is not gaining.
    expect(risingNote(A, true)).toBe('Rising, not a setup yet');
    expect(risingNote(A)).toBe('No signal yet, rising');
    expect(risingNote(C)).toBeNull();
    const card = render(<PrimeSetupsBoard signals={data.signals} />).container.textContent ?? '';
    expect(card).toContain('Rising, not a setup yet');
    cleanup();
    const badge = render(<StatusBadge status={A.status} signal={A} />).container.textContent ?? '';
    expect(badge).toBe('Rising');
    expect(render(<StatusBadge status={A.status} signal={A} />).container.querySelector('span')!.getAttribute('title')).toBe('No signal yet, rising');
    cleanup();
    expect(render(<StatusBadge status={C.status} signal={C} />).container.textContent).toBe('Watchlist Setup');
  });
});

describe('the tile never calls a flat or falling name a riser (follow-up to #414)', () => {
  it('a closing-in name whose score is not rising is the Closing in tile, with the figure said plainly', () => {
    const flat = row({ symbol: 'FLT', rsi: 40, rsiDelta: 2, histDelta: 0.3, scoreDelta: -2, score: 41 });
    const quiet = { ...data, signals: [flat] } as DashboardData;
    expect(derivePrimeSetups(quiet.signals).approaching[0]?.signal.symbol).toBe('FLT');
    const strip = render(<MetricStrip data={quiet} />).container.textContent ?? '';
    expect(strip).toContain('Closing in');
    expect(strip).toContain('FLT');
    expect(strip).toContain('score 41, not rising yet');
    expect(strip).not.toContain('Top riser');
  });
});

