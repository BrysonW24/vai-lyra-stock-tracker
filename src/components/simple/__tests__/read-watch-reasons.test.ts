/** The contract and insider reasons behind Home's Ones to watch: whose are read, in what words, and that Home is never held up. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import type { DashboardData, SignalRow, WatchlistRow } from '@/types/scanner';

const read = vi.hoisted(() => vi.fn());
vi.mock('@/lib/ingestion/sourced-reasons', () => ({ readSourcedReasons: read }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServerClient: async () => 'db' }));
import { readHomeWatchReasons } from '@/components/simple/read-watch-reasons';

const one = (symbol: string, score: number, extra: Partial<SignalRow> = {}): SignalRow => ({
  ...demoDashboardData.signals[0]!, symbol, score, status: 'strong_setup', sample: false, scoredOn: 'daily', volumeRatio: 2, distanceFromLow: 30, priceVsSma50: -4, ...extra,
});
const account = (signals: SignalRow[], extra: Partial<DashboardData> = {}): DashboardData =>
  ({ ...demoDashboardData, mode: 'supabase', signals, watchlist: [], portfolio: [], ...extra }) as DashboardData;
const award = { kind: 'gov_award', symbol: 'AAA', agency: 'Department of the Army', date: '2026-12-10', amountUsd: 48_000_000, sourceUrl: 'https://www.usaspending.gov/award/X', readAt: '2026-12-11T00:00:00Z' };
const buy = { kind: 'insider_buy', symbol: 'AAA', role: 'officer', date: '2026-12-08', dateIs: 'traded', valueUsd: 1_000_000, sourceUrl: 'https://www.sec.gov/x', readAt: '2026-12-11T00:00:00Z' };
const NONE = { bySymbol: {}, sources: [] };

describe('readHomeWatchReasons', () => {
  beforeEach(() => { read.mockReset().mockResolvedValue({}); });

  it('reads the three names the card lists, once, and none the reader has or the card leaves out', async () => {
    const have = [{ ...demoDashboardData.watchlist[0]!, symbol: 'HAVE' } as WatchlistRow];
    await readHomeWatchReasons(account([one('A', 80), one('B', 90), one('C', 85), one('D', 70), one('HAVE', 99), one('PLAIN', 98, { volumeRatio: 1 })], { watchlist: have }));
    expect(read.mock.calls).toEqual([['db', ['B', 'C', 'A'], { perName: 1, eachKind: true }]]);
  });

  it("gives the stock page's own words, the contract first, and names each source", async () => {
    read.mockResolvedValue({ AAA: [buy, award] });
    const found = await readHomeWatchReasons(account([one('AAA', 90), one('BBB', 80)]));
    expect(found.bySymbol.AAA?.map(({ short }) => short)).toEqual(['Department of the Army contract, US$48m so far (read 11 Dec), signed 10 Dec', 'An officer bought US$1.0m on 8 Dec']);
    expect(found.bySymbol.BBB).toBeUndefined();
    expect(found.sources).toEqual(['Filings: SEC', 'Contracts: USAspending']);
  });

  it('names no source that gave nothing', async () => {
    read.mockResolvedValue({ AAA: [award] });
    expect((await readHomeWatchReasons(account([one('AAA', 90)]))).sources).toEqual(['Contracts: USAspending']);
  });

  it('gives none when the read fails, and none when it is late, without waiting for it', async () => {
    read.mockRejectedValue(new Error('no answer'));
    expect(await readHomeWatchReasons(account([one('AAA', 90)]))).toEqual(NONE);
    read.mockReturnValue(new Promise(() => {}));
    expect(await readHomeWatchReasons(account([one('AAA', 90)]), 5)).toEqual(NONE);
  });

  it('asks for nothing with no name listed, with no account, or when the prices did not load', async () => {
    for (const data of [account([]), account([one('AAA', 90)], { mode: 'solo' }), account([one('AAA', 90)], { unavailable: true } as Partial<DashboardData>)]) {
      expect(await readHomeWatchReasons(data)).toEqual(NONE);
    }
    expect(read).not.toHaveBeenCalled();
  });
});
