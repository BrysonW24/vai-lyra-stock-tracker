/** A company, an index fund, another fund, or not known. The names and types are the price source's own, read 26 Dec 2026. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import { parseActions } from '../corporate-actions';
import { holdingKind, sourceKind } from '../holding-kind';
import { BROAD_INDEXES, INDEX_FUNDS } from '../index-funds';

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
    // Made-up names. The source calls each one a share.
    ['an ASX managed fund called a share', 'EQUITY', 'Example Global Fund (Managed Fund)', 'EXAMPLE GLOBAL [EXGF]', undefined],
    ['a US closed-end fund called a share', 'EQUITY', 'Example Equity Fund Inc.', undefined, undefined],
    ['a fund only its short name gives away', 'EQUITY', 'Example Global', 'EXAMPLE GLOBAL FUND [EXGF]', undefined],
    ['an index fund called a share', 'EQUITY', 'Example 500 Index Fund', undefined, 'fund'],
    ['an ASX company whose code is ETC', 'EQUITY', 'Example Technology Limited', 'EXAMPLE FPO [ETC]', 'company'],
    ['a company with fund inside a longer word', 'EQUITY', 'Example Fundamentals Limited', undefined, 'company'],
    ['a name that is only a code', 'EQUITY', undefined, '[EXGF]', undefined],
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

describe('the list of index funds', () => {
  const ISSUERS = ['www.ssga.com', 'advisors.vanguard.com', 'www.vanguard.com.au', 'www.ishares.com', 'www.blackrock.com', 'www.schwabassetmanagement.com', 'www.invesco.com', 'www.betashares.com.au'];

  it.each(Object.entries(INDEX_FUNDS))('%s names a broad share index and its issuer\'s own page', (symbol, { index, page }) => {
    expect(symbol).toMatch(/^[A-Z0-9]+(\.AX)?$/);
    expect(BROAD_INDEXES).toContain(index);
    expect(ISSUERS).toContain(new URL(page).hostname);
  });

  it('gives each fund a page of its own', () => {
    const pages = Object.values(INDEX_FUNDS).map(({ page }) => page);
    expect(new Set(pages).size).toBe(pages.length);
  });

  it('holds only share indexes: none is of gold, bitcoin, bonds, property, one industry or borrowed money', () => {
    for (const index of BROAD_INDEXES) expect(index).not.toMatch(/\b(gold|silver|bullion|bitcoin|ether|crypto|bonds?|treasury|credit|property|reit|active|geared|leveraged|bull|bear|2x|3x|sector|energy|cyber|health)\b/i);
  });

  it.each([
    ['hand-picked', ['ARKK', 'JEPI', 'HYGG.AX', 'MGOC.AX']],
    ['gold and silver', ['GLD', 'IAU', 'GOLD.AX', 'PMGOLD.AX', 'QAU.AX', 'ETPMAG.AX']],
    ['bitcoin', ['IBIT', 'GBTC', 'FBTC', 'VBTC.AX']],
    ['borrowed money', ['TQQQ', 'SQQQ', 'UPRO', 'GEAR.AX']],
    ['bonds, property, one industry or a chosen style', ['BND', 'VAF.AX', 'VAP.AX', 'HACK.AX', 'FUEL.AX', 'QUAL.AX', 'SPHQ']],
    ['a mix of funds', ['VDHG.AX', 'VDGR.AX', 'DHHF.AX']],
  ])('has no fund that is %s, so each is only "a fund"', (_name, symbols) => {
    for (const symbol of symbols) expect([symbol, holdingKind(symbol, { [symbol]: said('fund') })]).toEqual([symbol, 'other-fund']);
  });

  it('is not fooled by a code that is a word every object has', () => expect(holdingKind('constructor', null)).toBe('unknown'));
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

  it('is the same read for an ASX company when the ASX price feed is on and its history switch is not set', async () => {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    vi.stubEnv('ENABLE_EODHD_ASX', 'true');
    vi.stubEnv('EODHD_API_KEY', 'test-key');
    vi.stubEnv('EODHD_ASX_FULL_HISTORY', undefined);
    const { readActions } = await import('../corporate-actions');
    const company = { chart: { result: [{ meta: { currency: 'AUD', exchangeTimezoneName: 'Australia/Sydney', instrumentType: 'EQUITY', longName: 'Made Up Mining Limited' }, events: {} }] } };
    const answer = vi.fn(async (_input: string | URL | Request) => new Response(JSON.stringify(company)));
    expect(await readActions('MADEUP.AX', Date.parse('2026-12-11T00:00:00Z'), answer)).toMatchObject({ source: 'live', kind: 'company' });
    for (const [url] of answer.mock.calls) expect(String(url)).not.toContain('eodhd');
  });
});
