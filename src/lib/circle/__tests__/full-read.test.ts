import { beforeEach, describe, expect, it, vi } from 'vitest';
import { resetCacheForTests } from '@/lib/cache';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';
import type { FilingRow } from '@/lib/investor-filings';
import { marketSections, ownSections, type FullSection, type MarketInputs } from '../full-read';
import { dataCentreQuotes, readMarketPart, readOwnPart } from '../full-read-data';
import type { MarketQuote } from '@/lib/market/quote';
import type { LiveSources } from '../read-sources';
import { board, eightAm, monday, quiet } from './read-fixtures';

const MS = eightAm('2026-12-21');
const DATE = '2026-12-21';

const byId = (sections: FullSection[], id: string) => sections.find((s) => s.id === id);
/** The rows as text. Node's own date words differ by version ("Fri, 18 Dec", "30 Sept"), so both are read the one way. */
const said = (section: FullSection | undefined) => (section?.rows ?? []).map((r) => (r.kind === 'story' ? `${r.title} | ${r.meta}` : r.kind === 'company' ? `${r.symbol} ${r.value} | ${r.note}` : `${r.name} ${r.value ?? ''} | ${r.second ?? ''}`)).map((s) => s.replace(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun),/g, '$1').replace('Sept', 'Sep'));
const market = (more: Partial<MarketInputs> = {}) => marketSections({ ...monday(), ...more }, MS, DATE);

const fund = (positions: FilingRow['positions'], filing_date = '2026-11-16'): FilingRow => ({ manager_id: 'coatue-management', period_end: '2026-09-30', filing_date, form: '13F-HR', cik: '123', accession: '0001234567-26-123456', options: [], positions });
const award = { agency: 'NASA', recipient: 'Harrow Space', award_date: '2026-12-10', amount_text: '$42M', source_url: 'https://www.usaspending.gov/award/THREE' };

describe('the market part of the Full read', () => {
  it('has every headline of the day, not only the ones that fit the message', () => {
    const rows = said(byId(market(), 'new'));
    expect(rows.map((s) => s.split(' | ')[0])).toEqual(expect.arrayContaining(monday().headlines.map((h) => h.headline)));
    expect(rows).toContain('Kestrel Micro signs a five-year supply deal with a European carmaker | Example Wire · Mon 21 Dec, 5:00am');
  });

  it('keeps an unsafe address out of the page', () => {
    const headlines = [{ headline: 'A story', source: 'Wire', url: 'javascript:alert(1)', at: new Date(MS - 3_600_000).toISOString() }];
    expect(byId(market({ headlines }), 'new')).toBeUndefined();
  });

  it('shows a headline as in the news, or that none was found, or that the news was not read', () => {
    const [helped, none] = monday().smallCaps!;
    const rows = said(byId(market({ smallCaps: [helped!, none!, { ...none!, symbol: 'QLMM', newsRead: false }] }), 'small-caps'));
    expect(rows.find((r) => r.startsWith('PNNY'))).toContain('In the news: Pennyworth Labs wins approval for its home blood test (Example Wire)');
    expect(rows.find((r) => r.startsWith('TLWS'))).toContain('No news found');
    expect(rows.find((r) => r.startsWith('QLMM'))).toContain('News could not be read');
  });

  it('shows the week’s largest contracts, and the awards Lyra looks up by name only without them', () => {
    const withContracts = byId(market({ awards: [award] }), 'government')!;
    expect(said(withContracts)[0]).toBe('US$148M to Harrow Grid Services: Grid control software | Department of Energy · Thu 17 Dec');
    expect(withContracts.foot).toEqual(['Defense is left out: its contracts appear about 90 days late.']);
    const without = byId(market({ awards: [award], govContracts: null }), 'government')!;
    expect(said(without)).toEqual(['US$42M to Harrow Space | NASA · Thu 10 Dec']);
  });

  it('places the ASX 200 among the other markets, and leaves it out when too few were read', () => {
    const world = board('2026-12-18');
    world.moves.filter((m) => m.kind === 'index').forEach((m, i) => (m.change20d = i));
    const section = byId(market({ world }), 'australia')!;
    expect(section.rows).toHaveLength(10);
    expect(section.foot).toEqual(['The ASX 200 is 10th of 10.']);
    expect(byId(market(), 'australia')).toBeUndefined();
  });

  it('says a fund position is as it stood when the quarter ended', () => {
    const funds = [fund([{ symbol: 'TSM', action: 'increase', weight_pct: 7.9, name: 'TSM', cusip: '1' }, { symbol: 'NVDA', action: 'hold', weight_pct: 9, name: 'NVDA', cusip: '2' }] as FilingRow['positions'])];
    const section = byId(market({ funds }), 'filings')!;
    expect(said(section)).toEqual(['Coatue Management added to TSM | At 30 Sep · 7.9% of its reported shares']);
    expect(section.foot![0]).toContain('may have changed them since');
  });

  it('prints each theme with its average, and the day its US figures are from', () => {
    const themes = (more: Partial<MarketInputs>) => byId(market(more), 'themes')!;
    expect(said(themes({ themesTo: '2026-12-17' }))[0]).toBe('Robotics +5.2% | 3 of 5 fell · 8th a week ago');
    expect(themes({ themesTo: '2026-12-17' }).foot).toEqual([expect.stringMatching(/^US figures are from Thu,? 17 Dec\.$/)]);
    // With no ranks the board has the figures, so the day is the board's.
    expect(themes({ themeRanks: null }).foot).toEqual([expect.stringMatching(/^US figures are from Fri,? 18 Dec\.$/)]);
  });

  it("names where a day's results dates came from, and nothing when no source was stored", () => {
    const on = (source: string | null) => said(byId(market({ companies: [{ symbol: 'NVDA' }] as MarketInputs['companies'], earnings: [{ symbol: 'NVDA', date: DATE, source }] }), 'coming-up')!).find((row) => row.includes('1 company Lyra follows reports'));
    expect(on('Finnhub earnings and economic calendar')).toContain('Finnhub earnings calendar');
    expect(on('Company filing')).toContain('Company filing');
    expect(on(null)).not.toMatch(/Finnhub|filing|null/);
  });

  it('has no empty section on a day with nothing on file', () => {
    const sections = marketSections(quiet(null), MS, DATE);
    expect(sections.map((s) => s.id)).toEqual(['coming-up']);
    expect(sections.every((s) => s.rows.length)).toBe(true);
  });
});

describe('the reader’s part of the Full read', () => {
  const scan = (symbol: string, at: string, close: number, status: string, score: number, low?: number) => ({ symbol, candle_time: at, signal_status: status, signal_score: score, raw_payload: { close, distance_from_60_period_low: low, volume_ratio: 2 } });
  const last = '2026-12-18T20:30:00Z';
  const before = '2026-12-17T20:30:00Z';
  const own = () =>
    ownSections(
      {
        ...monday(),
        scans: [scan('KSTL', last, 52, 'strong_setup', 81, 2.5), scan('BWCL', last, 118, 'no_setup', 41), scan('NVRB', last, 42, 'watchlist_setup', 60, 4), scan('PNNY', last, 3.1, 'no_setup', 20), scan('ORDV', last, 30, 'watchlist_setup', 62, 9)],
        prior: [scan('KSTL', before, 50, 'watchlist_setup', 70), scan('BWCL', before, 119, 'no_setup', 41), scan('NVRB', before, 43, 'strong_setup', 76), scan('PNNY', before, 3, 'no_setup', 20), scan('ORDV', before, 29, 'watchlist_setup', 55)],
      },
      DATE,
    );

  it('names each holding with its move, score and next results', () => {
    expect(said(byId(own(), 'your-names'))).toEqual(['KSTL +4.0% | Score 70 to 81 · Strong setup', 'BWCL -0.8% | Score 41 · No setup · Results Wed 23 Dec']);
    // These scores are the hourly scan's, unlike most screens.
    for (const id of ['your-names', 'watched', 'setups']) expect(byId(own(), id)!.foot).toEqual(expect.arrayContaining(['Scores here use hourly prices.', 'Most other screens use daily prices, so they can differ.']));
    expect(byId(own(), 'near-lows')!.foot ?? []).toEqual([]);
  });

  it('says how far a watched name is from the level its reader set', () => {
    expect(said(byId(own(), 'watched'))).toEqual(['NVRB -2.3% | 2.4% above your level of US$41.00 · Score 76 to 60']);
  });

  it('keeps the setups near their lows and the names under US$5', () => {
    expect(said(byId(own(), 'near-lows'))).toEqual(['KSTL +4.0% | 2.5% above its 60-bar low · volume 2.0 times its average', 'NVRB -2.3% | 4.0% above its 60-bar low · volume 2.0 times its average']);
    expect(said(byId(own(), 'under-five'))).toEqual(['PNNY +3.3% | US$3.10 · Fri 18 Dec']);
    expect(said(byId(own(), 'setups'))).toEqual(['KSTL +4.0% | New strong setup · Score 70 to 81', 'ORDV +3.4% | Score rising · Score 55 to 62', 'NVRB -2.3% | Score falling · Score 76 to 60']);
  });

  it('shows the two ASX data-centre names only when both closed on the same day', () => {
    const quote = (symbol: string, sessionDate: string) => ({ valid: true, symbol, name: symbol, price: 11, previousClose: 10, currency: 'AUD', exchange: 'ASX', changePercent: null, sessionDate });
    const input = { ...quiet(null), world: null };
    expect(said(byId(ownSections({ ...input, asx: [quote('NXT.AX', DATE), quote('GMG.AX', DATE)] }, DATE), 'data-centres'))).toHaveLength(2);
    expect(byId(ownSections({ ...input, asx: [quote('NXT.AX', DATE), quote('GMG.AX', '2026-12-18')] }, DATE), 'data-centres')).toBeUndefined();
  });

  it('names the source each of the two closes came from', () => {
    const quote = (symbol: string, source?: string) => ({ valid: true, symbol, name: symbol, price: 11, previousClose: 10, currency: 'AUD', exchange: 'ASX', changePercent: null, sessionDate: DATE, source });
    const rows = said(byId(ownSections({ ...quiet(null), world: null, asx: [quote('NXT.AX', 'Yahoo Finance'), quote('GMG.AX', 'EODHD · ASX')] }, DATE), 'data-centres'));
    expect(rows.map((row) => row.split(' · ').at(-1))).toEqual(['Yahoo Finance', 'EODHD']);
  });
});

describe('the two ASX names: the first source before the capped feed', () => {
  // 6:00pm Sydney on Mon 21 Dec 2026 (AEDT, UTC+11), as an absolute instant.
  const SIX_PM = Date.parse('2026-12-21T07:00:00Z');
  const CLOSE = '2026-12-21T05:10:30Z'; // 4:10pm Sydney that day
  const yahoo = (more: Partial<MarketQuote> = {}) => async (symbol: string): Promise<MarketQuote> => ({ valid: true, symbol, name: symbol, price: 11, previousClose: 10, currency: 'AUD', exchange: 'ASX', changePercent: 10, asOf: CLOSE, source: 'Yahoo Finance', ...more });
  const feedQuote = (symbol: string): MarketQuote => ({ valid: true, symbol, name: symbol, price: 12, previousClose: 10, currency: 'AUD', exchange: 'ASX', changePercent: null, sessionDate: '2026-12-21', source: 'EODHD · ASX' });

  it('spends none of the feed when the first source has both closes', async () => {
    const feed = vi.fn(async (symbol: string) => feedQuote(symbol));
    const quotes = await dataCentreQuotes(SIX_PM, { first: yahoo(), feed });
    expect(feed).not.toHaveBeenCalled();
    expect(quotes.map((q) => [q.symbol, q.price, q.sessionDate, q.source])).toEqual([
      ['NXT.AX', 11, '2026-12-21', 'Yahoo Finance'],
      ['GMG.AX', 11, '2026-12-21', 'Yahoo Finance'],
    ]);
  });

  it('reads a morning answer as the close of the day before', async () => {
    const quotes = await dataCentreQuotes(eightAm('2026-12-22'), { first: yahoo(), feed: vi.fn() });
    expect(quotes.map((q) => q.sessionDate)).toEqual(['2026-12-21', '2026-12-21']);
  });

  it.each([
    ['a price from the middle of the session', { asOf: '2026-12-21T02:30:00Z' }],
    ['a price stamped just before the closing auction', { asOf: '2026-12-21T05:09:59Z' }],
    ['a price with no time', { asOf: null }],
    ['a price stamped in the future', { asOf: '2026-12-21T09:00:00Z' }],
    ['no close before it', { previousClose: null }],
    ['a zero price', { price: 0 }],
    ['another currency', { currency: 'USD' }],
    ['no answer', { valid: false, price: null }],
  ])('asks the feed when the first source gives %s', async (_, more) => {
    const feed = vi.fn(async (symbol: string) => feedQuote(symbol));
    const quotes = await dataCentreQuotes(SIX_PM, { first: yahoo(more as Partial<MarketQuote>), feed });
    expect(feed).toHaveBeenCalledTimes(2);
    expect(quotes.map((q) => q.source)).toEqual(['EODHD · ASX', 'EODHD · ASX']);
  });

  it('asks the feed for only the name the first source missed, and when the first source throws', async () => {
    const feed = vi.fn(async (symbol: string) => feedQuote(symbol));
    const first = async (symbol: string) => (symbol === 'GMG.AX' ? Promise.reject(new Error('down')) : yahoo()(symbol));
    const quotes = await dataCentreQuotes(SIX_PM, { first, feed });
    expect(feed.mock.calls.map((call) => call[0])).toEqual(['GMG.AX']);
    expect(quotes.map((q) => q.source)).toEqual(['Yahoo Finance', 'EODHD · ASX']);
  });

  it('gives nothing for a name neither source has, and never a zero', async () => {
    const quotes = await dataCentreQuotes(SIX_PM, { first: yahoo({ valid: false, price: null }), feed: async () => null });
    expect(quotes).toEqual([]);
  });

  it('keeps an answer the price lookup already took from the feed', async () => {
    const feed = vi.fn();
    const quotes = await dataCentreQuotes(SIX_PM, { first: async (symbol) => feedQuote(symbol), feed });
    expect(feed).not.toHaveBeenCalled();
    expect(quotes).toHaveLength(2);
  });
});

describe('reading the Full read', () => {
  beforeEach(() => resetCacheForTests());
  const io = (client: LiveSources['client']) => ({
    client,
    world: vi.fn().mockResolvedValue(board('2026-12-18')),
    headlines: vi.fn().mockResolvedValue(monday().headlines),
    filings: vi.fn().mockResolvedValue([]),
  });

  it('reads the market once for two readers at the same time, and keeps it for the next', async () => {
    const live = io(fakeSupabase({}));
    const [a, b] = await Promise.all([readMarketPart(live.client, MS, live), readMarketPart(live.client, MS, live)]);
    expect(b).toEqual(a);
    await readMarketPart(live.client, MS + 60_000, live);
    expect(live.world).toHaveBeenCalledOnce();
  });

  it('works with no database, and does not keep a read whose board failed', async () => {
    const live = io(null);
    live.world.mockRejectedValueOnce(new Error('no board'));
    const failed = await readMarketPart(null, MS, live);
    expect(byId(failed.sections, 'themes')).toBeUndefined();
    expect(byId(failed.sections, 'new')).toBeDefined();
    // The page says the board is missing, since the news alone would look like a whole read.
    expect(failed.boardRead).toBe(false);
    const next = await readMarketPart(null, MS, live);
    expect(next.boardRead).toBe(true);
    expect(byId(next.sections, 'themes')).toBeDefined();
  });

  it('leaves the new-contract rows of the awards table to their own reader', async () => {
    const tables: Record<string, Row[]> = { gov_awards: [{ ...award, kind: 'contract' }, { ...award, kind: 'new_contract', recipient: 'Not This One', source_url: 'https://www.usaspending.gov/award/FOUR' }, { ...award, kind: 'small_contract', recipient: 'Nor This One', source_url: 'https://www.usaspending.gov/award/FIVE' }] };
    const live = io(fakeSupabase(tables));
    expect(said(byId((await readMarketPart(live.client, MS, live)).sections, 'government'))).toEqual(['US$42M to Harrow Space | NASA · Thu 10 Dec']);
  });

  it('gives a reader their own names and nobody else’s', async () => {
    const db = fakeSupabase({
      portfolio_positions: [{ user_id: 'me', symbol: 'KSTL', is_active: true }, { user_id: 'other', symbol: 'SECRET', is_active: true }],
      watchlist_items: [],
    });
    const sections = await readOwnPart({ shared: db, own: db, user: 'me' }, MS, { world: async () => board('2026-12-18'), asx: async () => [] });
    expect(said(byId(sections, 'your-names'))).toEqual(['KSTL No price | Not in the scan']);
  });
});
