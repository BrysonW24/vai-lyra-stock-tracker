/** What Home calls new this week: which names, contracts and themes count, and that a figure not read is never nought. */
import { describe, expect, it } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import { readNewThisWeek } from '@/lib/new-this-week';
import type { ThemeRanks } from '@/lib/world/theme-ranks';
import type { DashboardData, SignalRow } from '@/types/scanner';

const NOW = Date.parse('2026-12-18T02:00:00Z');
type Reply = { data: unknown; error: unknown };
type Asked = Record<string, string[]>;

/** A stand-in for the two tables. Every step is kept, so a test can say what was asked. */
function db(replies: Record<string, Reply | Promise<Reply>>, asked: Asked = {}) {
  return {
    from: (table: string) => {
      const steps = (asked[table] ??= []);
      const chain: Record<string, unknown> = { then: (done: (r: Reply) => void, fail: (e: unknown) => void) => Promise.resolve(replies[table]!).then(done, fail) };
      for (const step of ['select', 'eq', 'in', 'gte', 'order', 'limit']) chain[step] = (...args: unknown[]) => { steps.push(`${step} ${JSON.stringify(args)}`); return chain; };
      return chain;
    },
  } as never;
}
const signal = (symbol: string, extra: Partial<SignalRow> = {}): SignalRow => ({ ...demoDashboardData.signals[0]!, symbol, status: 'strong_setup', sample: false, scoredDay: '2026-12-17', ...extra });
const account = (signals: SignalRow[], extra: Partial<DashboardData> = {}) => ({ ...demoDashboardData, mode: 'supabase', unavailable: false, signals, ...extra }) as DashboardData;
const first = (symbol: string, at?: string) => ({ symbol, stock_signals: at ? [{ candle_time: at }] : [] });
const contract = (id: string, tickers: string[], read_at = '2026-12-17T20:00:00Z') => ({ id, agency: 'NASA', recipient: id, amount_usd: 1, amount_text: 'US$1', award_date: '2026-12-15', summary: 'Work', source_url: 'https://www.usaspending.gov/award/X', tickers, read_at });
const theme = (label: string, newInTopFive: boolean) => ({ theme: label, label, newInTopFive, rankNow: 1, rankWeekAgo: 9, avg5d: 1, count: 3, down5d: 0 });
const ranks = (asOf = '2026-12-17') => async (): Promise<ThemeRanks> => ({ status: 'ok', asOf, usAsOf: asOf, themes: [theme('Quantum', true), theme('AI', false)] });
const good = { stock_tickers: { data: [first('RGTI', '2026-12-14T15:00:00Z'), first('LEU', '2026-12-05T15:00:00Z')], error: null }, gov_awards: { data: [contract('A', ['LEU']), contract('B', []), contract('C', ['XYZ'])], error: null } };
const SIGNALS = [signal('RGTI'), signal('LEU'), signal('RDW', { status: 'watchlist_setup' }), signal('NVDA'), signal('UUUU', { sample: true })];

describe('readNewThisWeek', () => {
  it('counts a small company strong now and not the week before, a contract to a company Lyra follows, and a theme new in the top five', async () => {
    const asked: Asked = {};
    expect(await readNewThisWeek(db(good, asked), account(SIGNALS), { now: NOW, ranks: ranks() })).toEqual({ since: '2026-12-11', smallCaps: ['RGTI'], contracts: 2, themes: ['Quantum'] });
    // Only small companies that are strong now are asked about, over a fortnight, the oldest first.
    expect(asked.stock_tickers).toEqual(expect.arrayContaining(['in ["symbol",["RGTI","LEU"]]', 'gte ["stock_signals.candle_time","2026-12-04T02:00:00.000Z"]', 'order ["candle_time",{"referencedTable":"stock_signals","ascending":true}]']));
  });

  it('says nought only when it looked and found none', async () => {
    const quiet = { ...good, gov_awards: { data: [contract('B', [])], error: null } };
    expect(await readNewThisWeek(db(quiet), account([signal('NVDA')]), { now: NOW, ranks: async () => ({ status: 'ok', asOf: '2026-12-17', usAsOf: null, themes: [theme('AI', false)] }) })).toMatchObject({ smallCaps: [], contracts: 0, themes: [] });
  });

  it('gives null, never nought, for each read that failed, and keeps the others', async () => {
    const failed = { data: null, error: { message: 'no' } };
    expect(await readNewThisWeek(db({ ...good, stock_tickers: failed }), account(SIGNALS), { now: NOW, ranks: ranks() })).toMatchObject({ smallCaps: null, contracts: 2, themes: ['Quantum'] });
    expect(await readNewThisWeek(db({ ...good, gov_awards: failed }), account(SIGNALS), { now: NOW, ranks: async () => { throw new Error('no'); } })).toMatchObject({ smallCaps: ['RGTI'], contracts: null, themes: null });
    expect(await readNewThisWeek(db({ ...good, stock_tickers: { data: [first('RGTI')], error: null } }), account(SIGNALS), { now: NOW, ranks: ranks() })).toMatchObject({ smallCaps: null });
    expect(await readNewThisWeek(null, account(SIGNALS), { now: NOW, ranks: async () => ({ status: 'unavailable' }) })).toMatchObject({ smallCaps: null, contracts: null, themes: null });
    expect(await readNewThisWeek(db(good), account(SIGNALS, { unavailable: true }), { now: NOW, ranks: ranks() })).toMatchObject({ smallCaps: null });
  });

  it('gives null for a source that stopped more than five days ago', async () => {
    const old = '2026-12-12T00:00:00Z';
    const stopped = { ...good, gov_awards: { data: [contract('A', ['LEU'], old)], error: null } };
    expect(await readNewThisWeek(db(stopped), account(SIGNALS.map((row) => ({ ...row, scoredDay: '2026-12-10' }))), { now: NOW, ranks: ranks('2026-12-10') })).toMatchObject({ smallCaps: null, contracts: null, themes: null });
  });

  it('waits no longer than it is given', async () => {
    const never = new Promise<Reply>(() => {});
    expect(await readNewThisWeek(db({ ...good, gov_awards: never }), account(SIGNALS), { now: NOW, ranks: ranks(), waitMs: 20 })).toMatchObject({ smallCaps: ['RGTI'], contracts: null, themes: ['Quantum'] });
  });
});
