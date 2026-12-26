/** What Home calls new this week: which names, contracts and themes count, and that a figure not read is never nought. */
import { describe, expect, it } from 'vitest';
import { demoDashboardData } from '@/lib/demo-data';
import type { StrongDay } from '@/lib/live-signals';
import { readNewThisWeek, readWeekContracts } from '@/lib/new-this-week';
import type { ThemeRanks } from '@/lib/world/theme-ranks';
import type { DashboardData, SignalRow } from '@/types/scanner';

const NOW = Date.parse('2026-12-18T02:00:00Z');
type Reply = { data: unknown; error: unknown };
type Asked = Record<string, string[]>;

/** A stand-in for the tables. Every step is kept, so a test can say what was asked. */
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
/** The fortnight's finished sessions, 4 to 17 December, strong on the days named. */
const SESSIONS = ['2026-12-04', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];
const sessions = (...strong: string[]): StrongDay[] => SESSIONS.map((day) => ({ day, strong: strong.includes(day) }));
/** RGTI turned strong on the 16th. LEU is strong now and was on the 8th too. */
const DAYS: Record<string, StrongDay[]> = { RGTI: sessions('2026-12-16', '2026-12-17'), LEU: sessions('2026-12-08', '2026-12-16', '2026-12-17') };
const days = (over: Record<string, StrongDay[]> = {}) => async (symbol: string) => ({ ...DAYS, ...over })[symbol] ?? [];
const contract = (id: string, tickers: string[], read_at = '2026-12-17T20:00:00Z') => ({ id, agency: 'NASA', recipient: id, amount_usd: 1, amount_text: 'US$1', award_date: '2026-12-15', summary: 'Work', source_url: 'https://www.usaspending.gov/award/X', tickers, read_at });
const theme = (label: string, newInTopFive: boolean) => ({ theme: label, label, newInTopFive, rankNow: 1, rankWeekAgo: 9, avg5d: 1, count: 3, down5d: 0 });
const ranks = (asOf = '2026-12-17') => async (): Promise<ThemeRanks> => ({ status: 'ok', asOf, usAsOf: asOf, themes: [theme('Quantum', true), theme('AI', false)] });
const good = { gov_awards: { data: [contract('A', ['LEU']), contract('B', []), contract('C', ['XYZ'])], error: null } };
const SIGNALS = [signal('RGTI'), signal('LEU'), signal('RDW', { status: 'watchlist_setup' }), signal('NVDA'), signal('UUUU', { sample: true })];

describe('readNewThisWeek', () => {
  it('counts a small company strong now and not the week before, a contract to a company Lyra follows, and a theme new in the top five', async () => {
    const asked: string[] = [];
    const strongDays = (symbol: string) => { asked.push(symbol); return days()(symbol); };
    expect(await readNewThisWeek(db(good), account(SIGNALS), { now: NOW, strongDays, ranks: ranks() })).toEqual({ since: '2026-12-11', smallCaps: ['RGTI'], contracts: 2, themes: ['Quantum'] });
    // Only small companies that are strong now are asked about.
    expect(asked).toEqual(['RGTI', 'LEU']);
    // From an earlier read, the themes carry the day they run to.
    expect(await readNewThisWeek(db(good), account(SIGNALS), { now: NOW, strongDays: days(), ranks: async () => ({ ...(await ranks()()), old: true }) as ThemeRanks })).toMatchObject({ themes: ['Quantum'], themesTo: '2026-12-17' });
  });

  it('reads both ends from the daily score, whatever the hourly rows in the table say', async () => {
    // Hourly, RGTI was strong ten days ago and LEU never was. Daily, RGTI is new and LEU is not.
    const asked: Asked = {};
    const hourly = { ...good, stock_tickers: { data: [{ symbol: 'RGTI', stock_signals: [{ candle_time: '2026-12-08T15:00:00Z' }] }, { symbol: 'LEU', stock_signals: [] }], error: null } };
    expect(await readNewThisWeek(db(hourly, asked), account(SIGNALS), { now: NOW, strongDays: days(), ranks: ranks() })).toMatchObject({ smallCaps: ['RGTI'] });
    expect(Object.keys(asked)).toEqual(['gov_awards']);
  });

  it('leaves out a name its last finished session does not call strong', async () => {
    expect(await readNewThisWeek(db(good), account(SIGNALS), { now: NOW, strongDays: days({ RGTI: sessions('2026-12-15') }), ranks: ranks() })).toMatchObject({ smallCaps: [] });
  });

  it('says nought only when it looked and found none', async () => {
    const quiet = { ...good, gov_awards: { data: [contract('B', [])], error: null } };
    expect(await readNewThisWeek(db(quiet), account([signal('NVDA')]), { now: NOW, strongDays: days(), ranks: async () => ({ status: 'ok', asOf: '2026-12-17', usAsOf: null, themes: [theme('AI', false)] }) })).toMatchObject({ smallCaps: [], contracts: 0, themes: [] });
  });

  it('gives null, never nought, for each read that failed, and keeps the others', async () => {
    const failed = { data: null, error: { message: 'no' } };
    expect(await readNewThisWeek(db(good), account(SIGNALS), { now: NOW, strongDays: async () => { throw new Error('no'); }, ranks: ranks() })).toMatchObject({ smallCaps: null, contracts: 2, themes: ['Quantum'] });
    expect(await readNewThisWeek(db({ ...good, gov_awards: failed }), account(SIGNALS), { now: NOW, strongDays: days(), ranks: async () => { throw new Error('no'); } })).toMatchObject({ smallCaps: ['RGTI'], contracts: null, themes: null });
    expect(await readNewThisWeek(db(good), account(SIGNALS), { now: NOW, strongDays: days({ LEU: [] }), ranks: ranks() })).toMatchObject({ smallCaps: null });
    // Prices that stop short of the week before cannot say a name is new, and nor can prices that ended a week ago.
    expect(await readNewThisWeek(db(good), account(SIGNALS), { now: NOW, strongDays: days({ RGTI: DAYS.RGTI!.slice(-3) }), ranks: ranks() })).toMatchObject({ smallCaps: null });
    expect(await readNewThisWeek(db(good), account(SIGNALS), { now: NOW, strongDays: days({ RGTI: DAYS.RGTI!.slice(0, 5) }), ranks: ranks() })).toMatchObject({ smallCaps: null });
    // The small companies need no table, so they stand when the tables cannot be reached.
    expect(await readNewThisWeek(null, account(SIGNALS), { now: NOW, strongDays: days(), ranks: async () => ({ status: 'unavailable' }) })).toMatchObject({ smallCaps: ['RGTI'], contracts: null, themes: null });
    expect(await readNewThisWeek(db(good), account(SIGNALS, { unavailable: true }), { now: NOW, strongDays: days(), ranks: ranks() })).toMatchObject({ smallCaps: null });
  });

  it('gives null for a source that stopped more than five days ago', async () => {
    const old = '2026-12-12T00:00:00Z';
    const stopped = { ...good, gov_awards: { data: [contract('A', ['LEU'], old)], error: null } };
    expect(await readNewThisWeek(db(stopped), account(SIGNALS.map((row) => ({ ...row, scoredDay: '2026-12-10' }))), { now: NOW, strongDays: days(), ranks: ranks('2026-12-10') })).toMatchObject({ smallCaps: null, contracts: null, themes: null });
  });

  it('gives the contracts page the same ones Home counted, with the week and the newest read', async () => {
    const replies = { gov_awards: { data: [contract('A', ['LEU']), contract('B', [], '2026-12-17T21:00:00Z'), contract('C', ['XYZ'])], error: null } };
    const asked: Asked = {};
    const week = await readWeekContracts(db(replies, asked), { now: NOW });
    const askedByHome: Asked = {};
    const home = await readNewThisWeek(db(replies, askedByHome), account(SIGNALS), { now: NOW, strongDays: days(), ranks: ranks() });
    expect(week?.contracts.map(({ id, awardedOn }) => [id, awardedOn])).toEqual([['A', '2026-12-15'], ['C', '2026-12-15']]);
    expect(week).toMatchObject({ since: home.since, to: '2026-12-18', readAt: '2026-12-17T21:00:00Z' });
    expect(week?.contracts.length).toBe(home.contracts);
    expect(asked).toEqual(askedByHome);
  });

  it('keeps the week in UTC, so a Sydney morning shows the days Home counted', async () => {
    // 8am on Sat 19 Dec in Sydney is still Fri 18 Dec in UTC.
    expect(await readWeekContracts(db(good), { now: Date.parse('2026-12-18T21:00:00Z') })).toMatchObject({ since: '2026-12-11', to: '2026-12-18' });
  });

  it('gives the page an empty week only when it looked, and null when it could not', async () => {
    expect(await readWeekContracts(db({ gov_awards: { data: [contract('B', [])], error: null } }), { now: NOW })).toMatchObject({ contracts: [] });
    expect(await readWeekContracts(null, { now: NOW })).toBeNull();
    expect(await readWeekContracts(db({ gov_awards: { data: null, error: { message: 'no' } } }), { now: NOW })).toBeNull();
    expect(await readWeekContracts(db({ gov_awards: { data: [contract('A', ['LEU'], '2026-12-12T00:00:00Z')], error: null } }), { now: NOW })).toBeNull();
    expect(await readWeekContracts(db({ gov_awards: new Promise<Reply>(() => {}) }), { now: NOW, waitMs: 20 })).toBeNull();
  });

  it('waits no longer than it is given', async () => {
    const never = new Promise<Reply>(() => {});
    expect(await readNewThisWeek(db({ ...good, gov_awards: never }), account(SIGNALS), { now: NOW, strongDays: days(), ranks: ranks(), waitMs: 20 })).toMatchObject({ smallCaps: ['RGTI'], contracts: null, themes: ['Quantum'] });
  });
});
