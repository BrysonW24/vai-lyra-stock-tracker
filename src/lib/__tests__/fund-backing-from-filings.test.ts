/**
 * Fund backing comes only from stored SEC filings, and says the quarter. The hand-typed list in content/investors
 * never feeds a score, a reason, the convergence read or the AI, and no stored filing means no claim.
 */
import { describe, expect, it, vi } from 'vitest';
import { backingFor, buildLifecycleCandidates, emergenceFor, stageFor } from '@/lib/small-cap-lifecycle';
import { buildSignalIntelligence } from '@/lib/signal-intelligence';
import { buildEmergenceGrounding } from '@/lib/ai/chat-context';
import { getThemeCompanies, INVESTORS, oldestCountingPeriod, storedFundMoves, type Investor, type StoredFundMove } from '@/lib/world-radar';

const company = getThemeCompanies().find((c) => c.sizeBucket === 'small' || c.sizeBucket === 'micro') ?? getThemeCompanies()[0];
const move = (over: Partial<StoredFundMove> = {}): StoredFundMove => ({
  fund: 'Manager A', firm: 'Firm A', symbol: company.symbol, action: 'new', periodEnd: '2026-09-30', filingDate: '2026-11-16', form: '13F-HR', ...over,
});

describe('storedFundMoves', () => {
  const inv = (source: Investor['source']): Investor => ({
    id: 'a', name: 'Manager A', firm: 'Firm A', strategy: 's', themes: [], filingType: '13F-HR', filingDate: '2026-11-16', periodEnd: '2026-09-30', previousPeriodEnd: '2026-06-30', source,
    moves: [{ symbol: 'NVDA', name: 'Nvidia', action: 'increase' }, { symbol: '', name: 'No ticker', action: 'new' }],
  });
  it('takes positions only from a filing read from SEC, with the quarter, and skips lines with no ticker', () => {
    expect(storedFundMoves([inv('sec')], new Date('2026-12-17T00:00:00Z'))).toEqual([{ fund: 'Manager A', firm: 'Firm A', symbol: 'NVDA', action: 'increase', comparedWith: '2026-06-30', periodEnd: '2026-09-30', filingDate: '2026-11-16', form: '13F-HR' }]);
  });
  it('counts the latest quarter whose deadline has passed, or the one before, and nothing older', () => {
    const at = new Date('2026-12-17T00:00:00Z'); // 30 Sep 2026 filings were due 14 Nov; 31 Dec ones are not due yet
    const old = (periodEnd: string) => ({ ...inv('sec'), periodEnd });
    expect(oldestCountingPeriod(at)).toBe('2026-06-30');
    expect(storedFundMoves([old('2026-09-30')], at)).toHaveLength(1);
    expect(storedFundMoves([old('2026-06-30')], at)).toHaveLength(1);
    expect(storedFundMoves([old('2026-03-31')], at)).toEqual([]);
    // A filing a year old (scion-asset-management's newest) earns nothing.
    expect(storedFundMoves([old('2025-09-30')], at)).toEqual([]);
    // Just before the deadline the previous quarter is still the latest due one.
    expect(oldestCountingPeriod(new Date('2026-11-13T00:00:00Z'))).toBe('2026-03-31');
    expect(oldestCountingPeriod(new Date('2026-11-14T00:00:00Z'))).toBe('2026-06-30');
  });
  it('a year-old filing gives no fund backing, no institutional point and no AI claim', () => {
    const stale = storedFundMoves([{ ...inv('sec'), periodEnd: '2025-09-30', moves: [{ symbol: company.symbol, name: 'x', action: 'new' }] }], new Date('2026-12-17T00:00:00Z'));
    expect(backingFor(company.symbol, undefined, stale).smartMoney).toBe(false);
    expect(buildSignalIntelligence({}, Date.now(), stale).feed.some((p) => p.kind === 'institutional')).toBe(false);
    expect(buildEmergenceGrounding({}, stale)).not.toMatch(/tracked fund/);
  });
  it('names the earlier quarter only when that filing is stored: a stored one more than a quarter back makes it held; none stored says "since its previous filing"', () => {
    const at = new Date('2026-12-17T00:00:00Z');
    const withPrev = (previousPeriodEnd?: string): Investor => ({ ...inv('sec'), previousPeriodEnd, moves: [{ symbol: 'NVDA', name: 'Nvidia', action: 'new' }, { symbol: 'AVGO', name: 'Broadcom', action: 'increase' }] });
    const next = storedFundMoves([withPrev('2026-06-30')], at);
    expect(next.map((m) => [m.action, m.comparedWith])).toEqual([['new', '2026-06-30'], ['increase', '2026-06-30']]);
    // Stored, but two quarters back: not a change from the quarter before it.
    expect(storedFundMoves([withPrev('2026-03-31')], at).map((m) => [m.action, m.comparedWith])).toEqual([['listed', undefined], ['listed', undefined]]);
    // Not stored: the gap is unknown, never worked out from dates. The change stands, with no quarter named.
    expect(storedFundMoves([withPrev(undefined)], at).map((m) => [m.action, m.comparedWith])).toEqual([['new', undefined], ['increase', undefined]]);
    const noEarlier = backingFor('NVDA', undefined, storedFundMoves([withPrev(undefined)], at));
    expect(noEarlier.sources[0]?.detail ?? '').not.toMatch(/compared with/);
  });
  it('with one stored filing per manager, as live, a real buy still counts and a reduce or exit claims nothing', () => {
    const at = new Date('2026-12-17T00:00:00Z');
    const manager = (id: string, moves: Investor['moves']): Investor => ({ ...inv('sec'), id, name: id, firm: id, moves, previousPeriodEnd: undefined }); // no previousPeriodEnd: nothing earlier is stored
    const moves = storedFundMoves([
      manager('ark-invest', [{ symbol: 'NVDA', name: 'Nvidia', action: 'increase' }, { symbol: 'PLTR', name: 'Palantir', action: 'reduce' }]),
      manager('coatue-management', [{ symbol: 'AVGO', name: 'Broadcom', action: 'increase' }, { symbol: 'TSM', name: 'TSMC', action: 'increase' }]),
      manager('situational-awareness-lp', [{ symbol: 'TSM', name: 'TSMC', action: 'exit' }]),
    ], at);
    const backs = (symbol: string) => moves.filter((m) => m.symbol === symbol && (m.action === 'new' || m.action === 'increase')).length;
    expect([backs('NVDA'), backs('AVGO'), backs('TSM'), backs('PLTR')]).toEqual([1, 1, 1, 0]);
    expect(moves.find((m) => m.symbol === 'NVDA')?.comparedWith).toBeUndefined();
    const tsm = getThemeCompanies().find((c) => c.symbol === 'TSM');
    if (tsm) expect(backingFor('TSM', undefined, moves).sources.find((x) => x.kind === 'smart-money')?.detail).toMatch(/since its previous filing/);
  });
  it('gives nothing for a hand-typed manager', () => {
    expect(storedFundMoves([inv('hand-typed'), inv(undefined)])).toEqual([]);
  });
});

describe('backing from stored filings only', () => {
  it('no stored move: no fund backing, even for a name the hand-typed list names', () => {
    const typedName = INVESTORS.flatMap((i) => i.moves).find((m) => m.symbol && getThemeCompanies().some((c) => c.symbol === m.symbol))!.symbol;
    const backing = backingFor(typedName);
    expect(backing.smartMoney).toBe(false);
    expect(backing.sources.some((s) => s.kind === 'smart-money')).toBe(false);
  });

  it('a stored move backs the name, carries its quarter, and adds the 26 points', () => {
    const none = backingFor(company.symbol);
    const backed = backingFor(company.symbol, undefined, [move()]);
    expect(backed.smartMoney).toBe(true);
    expect(backed.smartMoneyPeriod).toBe('2026-09-30');
    expect(backed.sources.find((s) => s.kind === 'smart-money')?.detail).toMatch(/new position in its 13F-HR for the quarter ended 30 Sep 2026/);
    const stage = stageFor(company, backed, 50);
    const gain = emergenceFor(company, backed, stage, 50).backing - emergenceFor(company, none, stage, 50).backing;
    expect(gain).toBeGreaterThan(0);
    expect(gain).toBeLessThanOrEqual(26);
  });

  it('a hold earns no points: it is mentioned as still held, never as a buy', () => {
    const held = backingFor(company.symbol, undefined, [move({ action: 'hold' })]);
    expect(held.smartMoney).toBe(false);
    expect(held.strength).toBe(backingFor(company.symbol).strength);
    expect(held.heldBy).toEqual([{ fund: 'Manager A', periodEnd: '2026-09-30' }]);
    const text = buildEmergenceGrounding(Object.fromEntries(getThemeCompanies().map((c) => [c.symbol, 60])), getThemeCompanies().map((c) => move({ symbol: c.symbol, action: 'hold' })));
    expect(text).toMatch(/still held by Manager A \(the quarter ended 30 Sep 2026\), which is not a new buy/);
  });

  it('says "since its previous filing" when the earlier quarter is not stored', () => {
    const backed = backingFor(company.symbol, undefined, [move()]);
    expect(backed.sources.find((x) => x.kind === 'smart-money')?.detail).toMatch(/for the quarter ended 30 Sep 2026, since its previous filing/);
  });

  it('names the quarter a new or larger position is measured against', () => {
    const backed = backingFor(company.symbol, undefined, [move({ comparedWith: '2026-06-30' })]);
    expect(backed.sources.find((x) => x.kind === 'smart-money')?.detail).toMatch(/for the quarter ended 30 Sep 2026, compared with the quarter ended 30 Jun 2026/);
  });

  it('a reduce or exit is not backing', () => {
    expect(backingFor(company.symbol, undefined, [move({ action: 'reduce' })]).smartMoney).toBe(false);
    expect(backingFor(company.symbol, undefined, [move({ action: 'exit' })]).smartMoney).toBe(false);
  });

  it('the Home reason names the quarter', () => {
    const c = buildLifecycleCandidates({}, [move()]).find((x) => x.symbol === company.symbol);
    if (c) expect(c.whyNow).toMatch(/a tracked fund \(the quarter ended 30 Sep 2026\)/);
  });

  it('the convergence read has no institutional point without a stored move, and says the quarter with one', () => {
    expect(buildSignalIntelligence({}, Date.now()).feed.filter((p) => p.kind === 'institutional')).toEqual([]);
    const withMove = buildSignalIntelligence({}, Date.now(), [move()]).feed.filter((p) => p.kind === 'institutional' && p.entity === company.symbol);
    expect(withMove).toHaveLength(1);
    expect(withMove[0].detail).toMatch(/the quarter ended 30 Sep 2026/);
  });

  it('the AI is told of fund backing only with a stored move, and then with its quarter', () => {
    const text = (moves: StoredFundMove[]) => buildEmergenceGrounding(Object.fromEntries(getThemeCompanies().map((c) => [c.symbol, 60])), moves);
    expect(text([])).not.toMatch(/smart-money|tracked fund/);
    const all = getThemeCompanies().filter((c) => c.sizeBucket === 'small' || c.sizeBucket === 'micro').map((c) => move({ symbol: c.symbol }));
    expect(text(all)).toMatch(/SEC filing \(the quarter ended 30 Sep 2026\)/);
  });
});


describe('fund filings that could not be read', () => {
  const grounding = (status: 'read' | 'failed' | 'not-connected') => buildEmergenceGrounding(Object.fromEntries(getThemeCompanies().map((c) => [c.symbol, 60])), [], status);
  it('the AI is told it is unknown, not that no fund backs a name', () => {
    expect(grounding('read')).not.toMatch(/unknown|could not be read/);
    expect(grounding('failed')).toMatch(/fund filings could not be read just now, so fund backing below is unknown, not absent/);
    expect(grounding('not-connected')).toMatch(/fund filings are not connected here/);
  });
  it('the page says so instead of "None on record"', async () => {
    const { buildSmallCapDetail } = await import('@/lib/small-caps-view');
    const symbol = getThemeCompanies().find((c) => c.sizeBucket === 'small' || c.sizeBucket === 'micro')!.symbol;
    const lines = (status: 'read' | 'failed' | 'not-connected') =>
      buildSmallCapDetail(symbol, [], false, [], status)?.evidence.find((e) => e.name === 'Disclosed backing')?.second ?? '';
    expect(lines('failed')).toMatch(/Fund filings could not be read just now/);
    expect(lines('not-connected')).toMatch(/Fund filings are not connected here/);
    expect(lines('failed')).not.toBe('None on record');
  });
});

describe('reading the stored filings', () => {
  const row = (id: string, period: string) => ({ manager_id: id, period_end: period, filing_date: '2026-11-16', form: '13F-HR', positions: [], options: [] });
  async function setup(handlers: { main: () => Promise<{ data: unknown; error: unknown }>; own?: (id: string) => Promise<{ data: unknown; error: unknown }> }) {
    vi.resetModules();
    const calls = { main: 0, own: [] as string[] };
    vi.doMock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'k' } }));
    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        from: () => ({
          select: () => ({
            in: () => ({ order: () => ({ limit: () => { calls.main += 1; return handlers.main(); } }) }),
            eq: (_c: string, id: string) => ({ order: () => ({ limit: () => { calls.own.push(id); return handlers.own!(id); } }) }),
          }),
        }),
      }),
    }));
    const cache = await import('@/lib/cache');
    cache.resetCacheForTests();
    const mod = await import('@/lib/investor-filings');
    const { getInvestors } = await import('@/lib/world-radar');
    return { ...mod, calls, ids: getInvestors().map((m) => m.id) };
  }
  const teardown = () => { vi.useRealTimers(); vi.doUnmock('@supabase/supabase-js'); vi.doUnmock('@/lib/env'); };

  it('is ONE query for every manager, kept for the next reader; a failure is remembered 15 seconds, then asked again', async () => {
    let fail = true;
    const ctx = await setup({ main: async () => (fail ? { data: null, error: { message: 'down' } } : { data: ctx.ids.map((id) => row(id, '2026-09-30')), error: null }) });
    vi.useFakeTimers();
    expect((await ctx.getFundMovesRead()).status).toBe('failed');
    expect(await ctx.getStoredFundMoves()).toEqual([]); // an outage reads as failed, never as "no funds"
    expect(ctx.calls.main).toBe(1); // remembered: the second read did not ask again
    fail = false;
    await vi.advanceTimersByTimeAsync(16_000);
    expect((await ctx.getFundMovesRead()).status).toBe('read');
    expect(ctx.calls.main).toBe(2);
    const before = ctx.calls.main;
    await ctx.getFundMovesRead();
    await ctx.getInvestorsRead();
    expect(ctx.calls.main).toBe(before); // kept: Home, chat and the tools share one read
    expect(ctx.calls.own).toEqual([]);
    teardown();
  });

  it('keeps the newest two filings of each manager', async () => {
    const ctx = await setup({ main: async () => ({ data: ctx.ids.flatMap((id) => ['2026-09-30', '2026-06-30', '2026-03-31', '2025-12-31'].map((p) => row(id, p))), error: null }) });
    const { investors } = await ctx.getInvestorsRead();
    expect(investors.every((i) => i.periodEnd === '2026-09-30' && i.previousPeriodEnd === '2026-06-30')).toBe(true);
    teardown();
  });

  it('a full answer that cut an older filer off reads that manager on its own', async () => {
    const ctx = await setup({
      // Every row of the full answer belongs to the others; the last manager's older filings fell off the end.
      main: async () => ({ data: ctx.ids.slice(0, -1).flatMap((id) => Array.from({ length: 6 }, (_v, n) => row(id, `2026-0${9 - n > 0 ? 9 - n : 1}-30`))).concat(Array.from({ length: 6 * ctx.ids.length - 6 * (ctx.ids.length - 1) }, () => row(ctx.ids[0], '2026-01-31'))), error: null }),
      own: async (id) => ({ data: [row(id, '2025-09-30')], error: null }),
    });
    const { investors } = await ctx.getInvestorsRead();
    expect(ctx.calls.own).toEqual([ctx.ids[ctx.ids.length - 1]]);
    expect(investors.find((i) => i.id === ctx.ids[ctx.ids.length - 1])?.periodEnd).toBe('2025-09-30');
    teardown();
  });

  it('counts a page read over 3 seconds as failed, and gives the chat 8', async () => {
    const ctx = await setup({ main: () => new Promise(() => undefined) });
    vi.useFakeTimers();
    const page = ctx.getFundMovesRead();
    await vi.advanceTimersByTimeAsync(3100);
    expect((await page).status).toBe('failed');
    await vi.advanceTimersByTimeAsync(16_000); // past the failure memory
    const chat = ctx.getFundMovesRead(ctx.CHAT_READ_MS);
    let settled = false;
    void chat.then(() => { settled = true; });
    await vi.advanceTimersByTimeAsync(5000);
    expect(settled).toBe(false); // still waiting at 5 s
    await vi.advanceTimersByTimeAsync(3200);
    expect((await chat).status).toBe('failed');
    teardown();
  });

  it('says not connected when there is no database, which is not a failure', async () => {
    vi.resetModules();
    vi.doMock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: undefined, NEXT_PUBLIC_SUPABASE_ANON_KEY: undefined } }));
    const { getFundMovesRead } = await import('@/lib/investor-filings');
    expect(await getFundMovesRead()).toEqual({ moves: [], status: 'not-connected' });
    vi.doUnmock('@/lib/env');
  });
});

describe('the unknown-not-absent note reaches the tools, the convergence block and the pages', () => {
  it('chat convergence block carries the note', async () => {
    const { buildConvergenceGrounding } = await import('@/lib/ai/chat-context');
    const momentum = Object.fromEntries(getThemeCompanies().map((c) => [c.symbol, 80]));
    const buys = getThemeCompanies().map((c) => move({ symbol: c.symbol, filingDate: new Date().toISOString().slice(0, 10) }));
    const block = buildConvergenceGrounding(momentum, Date.now(), buys, 'failed');
    expect(block).not.toBe('');
    expect(block).toMatch(/NOTE: fund filings could not be read just now, so institutional buying below is unknown, not absent/);
    expect(buildConvergenceGrounding(momentum, Date.now(), buys, 'read')).not.toMatch(/NOTE:/);
  });
});
