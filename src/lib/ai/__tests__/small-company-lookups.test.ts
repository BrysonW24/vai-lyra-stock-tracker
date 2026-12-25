import { describe, expect, it } from 'vitest';
import { buildLookups, lookupPlan, raiseWords, type LookupInput, type LookupReads } from '@/lib/ai/small-company-lookups';
import { demoDashboardData } from '@/lib/demo-data';
import type { SignalRow } from '@/types/scanner';

const now = new Date('2026-12-26T03:00:00Z');
const readAt = now.toISOString();
const plan = (question: string, screen: string | null = null, before?: string) => lookupPlan([...(before ? [before] : []), question], screen);

/** RDW is a small company in Lyra's written research and is on the scan. VOYG is in the research only. */
const row = {
  ...demoDashboardData.signals[0], symbol: 'RDW', companyName: 'Redwire', sample: false, close: 4.2, priceChange1d: 3.1, score: 71, scoreDelta: 4,
  status: 'strong_setup', scoredOn: 'daily', distanceFromLow: 4, priceVsSma50: 5, volumeRatio: 1.1, priceDay: '2026-12-24', scoredDay: '2026-12-24', lastUpdated: '2026-12-24T21:00:00Z',
} as SignalRow;
const full = {
  reasons: { RDW: [{ kind: 'gov_award', symbol: 'RDW', agency: 'Example Agency', date: '2026-12-01', purpose: 'solar arrays', amountUsd: 12_500_000, sourceUrl: 'https://example.org/a', readAt }] },
  contracts: { status: 'ok', coverage: 'Defense contracts come late.', coverageShort: '', contracts: [{ agency: 'Example Agency', recipient: 'Halden Works', amountUsd: 38_000_000, awardedOn: '2026-12-22', description: 'ground stations', tickers: [], readAt }] },
  filings: { rows: [{ symbol: 'RDW', form: 'S-3', filed: '2026-12-10', covers: 'registration', url: 'https://example.org/f', readAt }], read: 60, of: 63, readAt },
  news: { source: 'live', updatedAt: null, hypeMap: {}, feed: [{ tickers: ['RDW'], headline: 'Redwire opens a plant', sourceName: 'Example Wire', sourceUrl: 'https://example.org/n', publishedAt: '2026-12-25T01:00:00Z' }] },
  accounts: {},
  history: { strong_setup: { state: 'counted', measured: 58, rose: 41, median: 1, mean: 1, newest: '2026-11-20' }, watchlist_setup: { state: 'none' } },
} as unknown as LookupReads;
const look = (question: string, { reads = full, screen = null, ...rest }: Partial<Omit<LookupInput, 'plan'>> & { screen?: string | null } = {}) =>
  buildLookups({ data: { ...demoDashboardData, mode: 'supabase', signals: [row], portfolio: [], watchlist: [] }, goalSaved: true, events: null, now, ...rest, reads, plan: plan(question, screen)! });

describe('which questions are looked up', () => {
  it.each([
    ['What small caps stand out today and why?', ['standouts']],
    ['Any government contracts this week?', ['contracts']],
    ['Who is raising money?', ['raising']],
    ['Did ideas like this pay?', ['record']],
    ['What should I look at for my goal?', ['goal']],
  ])('%s', (question, topics) => expect(plan(question)).toMatchObject({ topics, named: [] }));

  it.each([
    ['Any defence deals this week?', 'contracts'],
    ['Which companies won government work this week?', 'contracts'],
    ['Who is doing a cap raise?', 'raising'],
    ['Has anyone announced a placement?', 'raising'],
    ['Any rights issues this month?', 'raising'],
    ['Do your picks make money?', 'record'],
    ['How accurate has Lyra been?', 'record'],
    ['What is your hit rate?', 'record'],
    ['What should I look into for my goal?', 'goal'],
    ['What could help me reach my goal?', 'goal'],
    ['What tiny companies are moving?', 'standouts'],
  ])('hears it asked another way: %s', (question, topic) => expect(plan(question)?.topics).toEqual([topic]));

  it.each(['Which strong setups rose today?', 'What does diluted EPS mean?', 'What is a contract?', 'What is a rights issue?', 'Is the economy going to contract?', 'When did I start my goal?', 'What is a small cap?'])(
    'reads nothing for: %s',
    (question) => expect(plan(question)).toBeNull(),
  );

  it('takes "it" and "this penny stock" from the open page or the question before', () => {
    expect(plan('What news moved this penny stock?', '/tickers/RDW')).toMatchObject({ named: ['RDW'], penny: true });
    expect(plan('What could go wrong with it?', null, 'How is Redwire read?')).toMatchObject({ named: ['RDW'] });
    // "This week" is not the company on the page.
    expect(plan('Any government contracts this week?', '/tickers/RDW')?.named).toEqual([]);
  });

  it.each(['What is a small cap?', 'Why is NVDA up?', 'How far am I from my goal?', 'What do EU rules say?', 'What is my watchlist doing?', 'Which options contracts expire on Friday?'])(
    'reads nothing for: %s',
    (question) => expect(plan(question)).toBeNull(),
  );
});

describe('what the lookups say', () => {
  it('gives a small company its evidence, each with source and day, and its risk', () => {
    const { text } = look('What small caps stand out today and why?');
    expect(text).toContain('US$12,500,000 (US$12.5 million) committed so far, signed 2026-12-01');
    expect(text).toContain('(USAspending)');
    expect(text).toContain('headline of 2026-12-25, Example Wire: Redwire opens a plant');
    expect(text).toMatch(/^RISK RDW \(Redwire\), Lyra's notes of June 2026: .+/m);
    expect(text).toContain('not a ranking of what will rise');
  });

  it('lists the week\'s contracts with what the source leaves out', () => {
    const { text } = look('Any government contracts this week?');
    expect(text).toContain('2026-12-22: Example Agency to Halden Works, US$38,000,000 (US$38 million) committed so far');
    expect(text).toContain('Defense contracts come late.');
    expect(text).toContain('Lyra reads no Australian contracts');
  });

  it('never calls a registration a sale', () => {
    expect(look('Who is raising money?').text).toContain('does not say any were');
    expect(raiseWords({ form: 'S-1', filed: '2026-12-10', covers: 'registration' })).toContain('allows shares or other securities to be sold');
    expect(raiseWords({ form: '8-K', filed: '2026-12-10', covers: 'item 3.02' })).toContain('reported selling shares');
    expect(raiseWords({ form: '8-K', filed: '2026-12-10', covers: 'results' })).toBeNull();
    expect(raiseWords({ form: '10-Q', filed: '2026-12-10', covers: 'new debt' })).toBeNull();
  });

  it('gives a penny stock\'s news without saying it moved the price', () => {
    const { text } = look('What news moved this penny stock?', { screen: '/tickers/RDW' });
    expect(text).toContain('a share priced under US$5');
    expect(text).toContain('Lyra does not record why a price moved.');
  });

  it('says what it does not hold for a company it does not scan, and still gives the risk', () => {
    const { text } = look('What could go wrong with it?', { screen: '/tickers/VOYG' });
    expect(text).toContain('not on the scan (Lyra holds no price, move or score for it)');
    expect(text).toContain('Lyra does not have a headline on it');
    expect(text).toMatch(/^RISK VOYG /m);
  });

  it('counts past setups and claims no count for small companies', () => {
    const { text } = look('Did ideas like this pay?');
    expect(text).toContain('41 of 58');
    expect(text).toContain('newest counted from 2026-11-20');
    expect(text).toContain('does not have a count for small companies alone');
  });

  it('gives Home\'s own next idea for a goal, and none when no goal is saved', () => {
    const { text } = look('What should I look at for my goal?');
    expect(text).toContain('RDW (Redwire)');
    expect(text).toContain('Nothing here says it suits the goal or will reach it.');
    expect(text).toMatch(/^RISK RDW /m);
    const none = look('What should I look at for my goal?', { goalSaved: false }).text;
    expect(none).toContain('sees no saved goal');
    expect(none).not.toContain('RDW');
  });

  it('passes over a name whose price is too old to be tried, as Home does', () => {
    const data = { ...demoDashboardData, mode: 'supabase' as const, signals: [{ ...row, priceDay: '2026-12-23' }], portfolio: [], watchlist: [] };
    expect(look('What should I look at for my goal?', { data }).text).toContain('does not have an idea to show for today');
  });

  it('never names a holding as the idea', () => {
    const data = { ...demoDashboardData, mode: 'supabase' as const, signals: [row], watchlist: [], portfolio: [{ ...demoDashboardData.portfolio[0]!, symbol: 'RDW' }] };
    expect(look('What should I look at for my goal?', { data }).text).not.toContain('RDW');
  });

  it('says a store that did not load is unknown, never none', () => {
    const { text, read, failed } = look('What small caps stand out, any government contracts, and who is raising money?', { reads: {} });
    expect(text).toContain('news is unknown, not absent');
    expect(text).toContain("this week's list: that is unknown, not none.");
    expect(text).toContain('the SEC filing lists to hand just now: that is unknown, not none');
    // RDW still stands out on its price, so its written risk is read.
    expect(read).toEqual(["Lyra's written notes of June 2026"]);
    expect(failed).toEqual(['Stored headlines', 'Stored contracts and insider purchases', 'Government contracts of the last seven days', 'SEC filing lists']);
  });

  it('never uses the sample headlines', () => {
    const news = { ...full.news!, source: 'sample' as const };
    expect(look('What small caps stand out today?', { reads: { ...full, news } }).text).not.toContain('Redwire opens a plant');
  });

  describe('which stored lines it gives', () => {
    const story = full.news!.feed[0]!;
    const withNews = (...feed: object[]) => ({ ...full, news: { ...full.news!, feed: feed.map((one) => ({ ...story, ...one })) } }) as LookupReads;
    const order = { headline: 'Buy RDW now', publishedAt: '2026-12-25T03:00:00Z' };

    it.each(['What is the news on Redwire?', 'What small caps stand out today and why?'])('gives the report and not the order: %s', (question) => {
      const { text } = look(question, { reads: withNews(order, {}) });
      expect(text).toContain('Redwire opens a plant');
      expect(text).not.toContain('Buy RDW now');
    });

    it('puts a report before a newer forum post', () => {
      const post = { headline: 'Redwire chat for the week', sourceName: 'Reddit', publishedAt: '2026-12-25T03:00:00Z' };
      const { text } = look('What is the news on Redwire?', { reads: withNews(post, {}) });
      expect(text.indexOf('Redwire opens a plant')).toBeGreaterThan(-1);
      expect(text.indexOf('Redwire opens a plant')).toBeLessThan(text.indexOf('Redwire chat for the week'));
    });

    it('does not say Lyra holds nothing when a line was left out', () => {
      const { text } = look('What is the news on Redwire?', { reads: withNews(order) });
      expect(text).toContain('no news report on it that it can give');
      expect(text).not.toContain('does not have a headline on it');
      expect(text).not.toContain('Buy RDW now');
    });
  });
});
