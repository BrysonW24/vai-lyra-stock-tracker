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
    id: 'a', name: 'Manager A', firm: 'Firm A', strategy: 's', themes: [], filingType: '13F-HR', filingDate: '2026-11-16', periodEnd: '2026-09-30', source,
    moves: [{ symbol: 'NVDA', name: 'Nvidia', action: 'increase' }, { symbol: '', name: 'No ticker', action: 'new' }],
  });
  it('takes positions only from a filing read from SEC, with the quarter, and skips lines with no ticker', () => {
    expect(storedFundMoves([inv('sec')], new Date('2026-12-17T00:00:00Z'))).toEqual([{ fund: 'Manager A', firm: 'Firm A', symbol: 'NVDA', action: 'increase', periodEnd: '2026-09-30', filingDate: '2026-11-16', form: '13F-HR' }]);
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

describe('getStoredFundMoves', () => {
  it('is empty when the read fails, so no fund claim is made', async () => {
    vi.resetModules();
    vi.doMock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'k' } }));
    vi.doMock('@supabase/supabase-js', () => ({ createClient: () => ({ from: () => ({ select: () => ({ eq: () => ({ order: () => ({ limit: async () => ({ data: null, error: { message: 'down' } }) }) }) }) }) }) }));
    const { getStoredFundMoves } = await import('@/lib/investor-filings');
    expect(await getStoredFundMoves()).toEqual([]);
    vi.doUnmock('@supabase/supabase-js');
    vi.doUnmock('@/lib/env');
  });

  it('reads the newest filings of EACH manager, so a busy filer cannot push another off the end', async () => {
    vi.resetModules();
    const asked: string[] = [];
    vi.doMock('@/lib/env', () => ({ env: { NEXT_PUBLIC_SUPABASE_URL: 'https://x.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'k' } }));
    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        from: () => ({
          select: () => ({
            eq: (_col: string, id: string) => {
              asked.push(id);
              return { order: () => ({ limit: async (n: number) => ({ data: [{ manager_id: id, period_end: '2026-09-30', filing_date: '2026-11-16', form: '13F-HR', positions: [], options: [], n }].slice(0, n), error: null }) }) };
            },
          }),
        }),
      }),
    }));
    const { getInvestorsRead } = await import('@/lib/investor-filings');
    const { getInvestors } = await import('@/lib/world-radar');
    const read = await getInvestorsRead();
    expect(asked.sort()).toEqual(getInvestors().map((m) => m.id).sort());
    expect(read.failed).toBe(false);
    expect(read.investors.every((i) => i.source === 'sec' && i.periodEnd === '2026-09-30')).toBe(true);
    vi.doUnmock('@supabase/supabase-js');
    vi.doUnmock('@/lib/env');
  });
});
