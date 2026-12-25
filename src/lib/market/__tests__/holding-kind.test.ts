/** A company, an index fund, another fund, or not known. The names and types are the price source's own, read 26 Dec 2026. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import { parseActions } from '../corporate-actions';
import { holdingKind, sourceKind } from '../holding-kind';

const said = (kind?: 'company' | 'fund') => ({ currency: 'USD', dividends: [], splits: [], closes: {}, readAt: 'now', ...(kind ? { kind } : {}) });

describe('what the price source says a code is', () => {
  it.each([
    ['a US company', 'EQUITY', 'NVIDIA Corporation', 'NVIDIA Corporation', 'company'],
    ['an ASX company', 'EQUITY', 'BHP Group Limited', 'BHP GROUP FPO [BHP]', 'company'],
    ['a listed investment company', 'EQUITY', 'Argo Investments Limited', 'ARGO FPO [ARG]', 'company'],
    ['a US fund', 'ETF', 'Invesco QQQ Trust', 'Invesco QQQ Trust, Series 1', 'fund'],
    ['a fund with no name', 'ETF', undefined, undefined, 'fund'],
    ['an unlisted fund', 'MUTUALFUND', 'Vanguard MStar Total Stk Mkt Idx Admiral', undefined, 'fund'],
    ['an ASX fund called a share', 'EQUITY', 'Vanguard Morningstar US Total Market Shares Index ETF', 'VUSTOTAL CDI 1:1 [VTS]', 'fund'],
    ['ASX gold called a share', 'EQUITY', 'Global X Physical Gold Structured', 'GBLX GOLD GBLX GOLD [GOLD]', 'fund'],
    ['a share with no name', 'EQUITY', undefined, ' ', undefined],
    ['a coin', 'CRYPTOCURRENCY', 'Bitcoin USD', undefined, undefined],
    ['an answer with no type', undefined, 'NVIDIA Corporation', undefined, undefined],
  ])('%s', (_name, instrumentType, longName, shortName, kind) => {
    expect(sourceKind({ instrumentType, longName, shortName })).toBe(kind);
  });
});

describe('what a holding is', () => {
  const actions: ActionsBySymbol = { NVDA: said('company'), GLD: said('fund'), 'VTS.AX': said('company'), ODD: said(), GONE: null };

  it.each([
    ['NVDA', 'company'],
    ['GLD', 'other-fund'],
    ['ODD', 'unknown'],
    ['GONE', 'unknown'],
    ['NEVER', 'unknown'],
    // On the list, whatever the source calls it.
    ['VTS.AX', 'index-fund'],
    // Bought by another company: its letters now price a fund.
    ['ANSS', 'company'],
  ])('%s is %s', (symbol, kind) => expect(holdingKind(symbol, actions)).toBe(kind));

  it('is not guessed when nothing was read: only the listed index funds are known', () => {
    expect(holdingKind('NVDA', null)).toBe('unknown');
    expect(holdingKind('SPY', null)).toBe('index-fund');
  });
});

describe('the read a holding\'s dividends come from', () => {
  afterEach(() => vi.unstubAllEnvs());
  const chart = { chart: { result: [{ meta: { currency: 'USD', exchangeTimezoneName: 'America/New_York', instrumentType: 'ETF', longName: 'SPDR Gold Shares' }, events: {} }] } };

  it('carries what the holding is', () => expect(parseActions(chart, 'now')).toMatchObject({ kind: 'fund' }));

  it('carries it too when the dividends are the stored ones and only the splits are asked for', async () => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://db.example.test');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'anon-key');
    const { readActions } = await import('../corporate-actions');
    const stored = [{ ex_date: '2026-03-12', amount: 0.24, currency: 'USD', read_at: '2026-12-10T14:00:00Z' }];
    const answer = vi.fn(async (input: string | URL | Request) => new Response(JSON.stringify(String(input).includes('/rest/v1/dividends') ? stored : chart)));
    expect(await readActions('KINDSTORED', Date.parse('2026-12-11T00:00:00Z'), answer)).toMatchObject({ source: 'stored', kind: 'fund', splits: [] });
  });
});
