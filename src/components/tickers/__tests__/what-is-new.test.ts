/**
 * "What is new" on the stock page (ticker-v3.html, frame 1f): the rows and the two watch reasons made from
 * the one read of sourced reasons. The reasons below have the shape `readSourcedReasons` returns in
 * Production: a figure that is not known is absent, and a made-up company.
 */
import { describe, expect, it } from 'vitest';
import { sourcedWatchReasons, usdShort, sourcesOf, whatIsNew, type AwardReason } from '@/components/tickers/what-is-new';
import { whereADotSits } from '@/components/tickers/where-a-dot-sits';
import type { SourcedReason } from '@/lib/ingestion/sourced-reasons';

const READ = '2026-12-23T10:41:00Z';
const FILING = 'https://www.sec.gov/Archives/edgar/data/1/000000000126000001/form4.xml';
const AWARD = 'https://www.usaspending.gov/award/CONT_AWD_NWR_1';

const bought = (over: Partial<Extract<SourcedReason, { kind: 'insider_buy' }>> = {}): SourcedReason => ({
  kind: 'insider_buy', symbol: 'NWR', role: 'officer', date: '2026-12-10', dateIs: 'traded', valueUsd: 1_000_000, shares: 12_000, sourceUrl: FILING, readAt: READ, ...over,
});
const awarded = (over: Partial<AwardReason> = {}): AwardReason => ({
  kind: 'gov_award', symbol: 'NWR', agency: 'Department of Defense', date: '2026-09-11', amountUsd: 48_000_000, sourceUrl: AWARD, readAt: READ, ...over,
});

describe('US dollars in short words', () => {
  it('writes the drawn figures', () => {
    expect(usdShort(1_000_000)).toBe('US$1.0m');
    expect(usdShort(48_000_000)).toBe('US$48m');
    expect(usdShort(330_000)).toBe('US$330k');
    expect(usdShort(412_000_000)).toBe('US$412m');
    expect(usdShort(2_200_000_000)).toBe('US$2.2bn');
    expect(usdShort(850)).toBe('US$850');
  });

  it('rounds first and picks the unit after', () => {
    expect(usdShort(999_600)).toBe('US$1.0m');
    expect(usdShort(9_960_000)).toBe('US$10m');
    expect(usdShort(999_700_000)).toBe('US$1.0bn');
    expect(usdShort(1_499)).toBe('US$1k');
  });

  it('has no words for a figure that is not known', () => {
    for (const none of [undefined, null, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) expect(usdShort(none)).toBeNull();
  });
});

describe('the rows', () => {
  it('an insider purchase reads as drawn: the role class, the day and the amount', () => {
    expect(whatIsNew([bought()])).toEqual([
      { id: `insider:2026-12-10:${FILING}`, kind: 'insider', title: 'An officer bought shares', meta: 'Insider · 10 Dec', value: 'US$1.0m', href: FILING, day: '2026-12-10', dated: { kind: 'event', day: '2026-12-10' } },
    ]);
  });

  it('names an insider by role class only', () => {
    expect(whatIsNew([bought({ role: 'director' })])[0]!.title).toBe('A director bought shares');
    expect(whatIsNew([bought({ role: 'large owner' })])[0]!.title).toBe('A large owner bought shares');
  });

  it('a contract reads "so far", because the figure is the money committed so far', () => {
    expect(whatIsNew([awarded()])).toEqual([
      { id: `contract:2026-09-11:${AWARD}`, kind: 'contract', title: 'Department of Defense', short: 'Department of Defense contract', meta: 'Contract · 11 Sep', value: 'US$48m', valueNote: 'so far, read 23 Dec', href: AWARD, day: '2026-09-11', dated: { kind: 'event', day: '2026-09-11' } },
    ]);
  });

  it('carries the record\'s own words for what was bought, as written, and none when it says nothing', () => {
    expect(whatIsNew([awarded({ purpose: 'Warehouse robots and sorting arms' })])[0]!.purpose).toBe('Warehouse robots and sorting arms');
    expect(whatIsNew([awarded()])[0]).not.toHaveProperty('purpose');
    expect(whatIsNew([awarded({ purpose: '  ' })])[0]).not.toHaveProperty('purpose');
  });

  it('a contract leads with what was bought, and names the buyer on the small line', () => {
    const words = (over: Partial<AwardReason>) => { const [row] = whatIsNew([awarded({ agency: 'US Army', ...over })]); return [row!.title, row!.meta]; };
    expect(words({ purpose: 'Warehouse robots' })).toEqual(['Warehouse robots', 'Contract · US Army · 11\u00a0Sep']);
    expect(words({ purpose: 'Warehouse robots', dateIs: 'started' })).toEqual(['Warehouse robots', 'Contract · US Army · work from 11\u00a0Sep']);
    // With no words of its own the buyer leads, and is not said twice.
    expect(words({})).toEqual(['US Army', 'Contract · 11 Sep']);
    expect(words({ purpose: '  ' })).toEqual(['US Army', 'Contract · 11 Sep']);
  });

  it('a contract dated by the day its work starts is never worded as signed, and has no dot', () => {
    const [row] = whatIsNew([awarded({ dateIs: 'started', date: '2026-10-01' })]);
    expect(row!.meta).toBe('Contract · work from 1 Oct');
    expect(row!.dated).toBeNull();
    expect(sourcedWatchReasons([awarded({ dateIs: 'started', date: '2026-10-01' })])[0]!.long).toBe('Department of Defense contract, work from 1 Oct, US$48m committed so far, read 23 Dec');
  });

  it('leaves out a figure the source did not give, and its "so far" with it', () => {
    const [contract] = whatIsNew([awarded({ amountUsd: undefined })]);
    expect(contract).not.toHaveProperty('value');
    expect(contract).not.toHaveProperty('valueNote');
    expect(whatIsNew([bought({ valueUsd: undefined })])[0]).not.toHaveProperty('value');
  });

  it('a filing with no trade date says it is the filing day', () => {
    const [row] = whatIsNew([bought({ dateIs: 'filed', date: '2026-12-14' })]);
    expect(row!.meta).toBe('Insider · filed 14 Dec');
    expect(row!.dated).toEqual({ kind: 'published', day: '2026-12-14' });
  });

  it('runs newest first whatever order the read gave, and keeps that order within a day', () => {
    const rows = whatIsNew([awarded(), bought(), bought({ date: '2026-11-30', sourceUrl: `${FILING}?b` }), awarded({ date: '2026-12-10', sourceUrl: `${AWARD}_2` })]);
    expect(rows.map((r) => `${r.kind} ${r.day}`)).toEqual(['insider 2026-12-10', 'contract 2026-12-10', 'insider 2026-11-30', 'contract 2026-09-11']);
    expect(new Set(rows.map((r) => r.id)).size).toBe(4);
  });

  it('a name with nothing new has no rows', () => {
    expect(whatIsNew([])).toEqual([]);
    expect(whatIsNew(undefined)).toEqual([]);
    expect(whatIsNew(null)).toEqual([]);
  });
});

describe('each row carries what the dot rule needs', () => {
  const chart = { dates: ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15'], lastDayFinished: true };

  it('a trade sits on its own date', () => {
    expect(whereADotSits(whatIsNew([bought()])[0]!.dated!, chart, 'NWR')).toEqual({ placed: true, session: '2026-12-10' });
  });

  it('a filing day with no time has a row and no dot', () => {
    const [row] = whatIsNew([bought({ dateIs: 'filed', date: '2026-12-14' })]);
    expect(whereADotSits(row!.dated!, chart, 'NWR')).toEqual({ placed: false, why: 'no-time' });
  });
});

describe('the reasons added to "Why it is one to watch"', () => {
  it('each carries its amount, the contract first', () => {
    expect(sourcedWatchReasons([bought(), awarded()])).toEqual([
      { short: 'Department of Defense contract, US$48m so far (read 23 Dec), signed 11 Sep', long: 'Department of Defense contract, signed 11 Sep, US$48m committed so far, read 23 Dec', from: 'Award record · 11 Sep' },
      { short: 'An officer bought US$1.0m on 10 Dec', long: 'An officer bought US$1.0m of shares on 10 Dec', from: 'SEC filing · bought 10 Dec' },
    ]);
  });

  it('gives one reason of each kind, the newest, and never adds two purchases up', () => {
    const reasons = sourcedWatchReasons([
      bought({ date: '2026-12-01', valueUsd: 400_000 }), bought({ date: '2026-12-10', valueUsd: 600_000, role: 'director' }),
      awarded({ date: '2026-09-11' }), awarded({ date: '2026-10-02', amountUsd: 7_000_000, agency: 'Department of Energy' }),
    ]);
    expect(reasons.map((r) => r.short)).toEqual(['Department of Energy contract, US$7.0m so far (read 23 Dec), signed 2 Oct', 'A director bought US$600k on 10 Dec']);
  });

  it('says less when the amount is not known, never a zero', () => {
    expect(sourcedWatchReasons([awarded({ amountUsd: undefined })])).toEqual([{ short: 'Department of Defense contract, signed 11 Sep', long: 'Department of Defense contract, signed 11 Sep', from: 'Award record · 11 Sep' }]);
    expect(sourcedWatchReasons([bought({ valueUsd: undefined })])).toEqual([{ short: 'An officer bought shares on 10 Dec', long: 'An officer bought shares on 10 Dec', from: 'SEC filing · bought 10 Dec' }]);
  });

  it('a filing with no trade date is said to be a filing', () => {
    expect(sourcedWatchReasons([bought({ dateIs: 'filed', date: '2026-12-14' })])[0]!.long).toBe('An officer bought US$1.0m of shares in a filing of 14 Dec');
    expect(sourcedWatchReasons([bought({ dateIs: 'filed', date: '2026-12-14' })])[0]!.from).toBe('SEC filing · filed 14 Dec');
    expect(sourcedWatchReasons([awarded({ dateIs: 'started', date: '2026-10-01' })])[0]!.from).toBe('Award record · work from 1 Oct');
  });

  it('no reason and no row says the price moved', () => {
    const words = [...sourcedWatchReasons([bought(), awarded()]).flatMap((r) => [r.short, r.long]), ...whatIsNew([bought(), awarded()]).flatMap((r) => [r.title, r.meta, r.valueNote ?? ''])].join(' ');
    expect(words).not.toMatch(/\b(because|after which|sent the|lifted|drove|pushed|rose|fell|jumped|moved)\b/i);
  });

  it('a name with nothing sourced adds no reason', () => {
    expect(sourcedWatchReasons([])).toEqual([]);
    expect(sourcedWatchReasons(undefined)).toEqual([]);
  });
});

describe('the sources the page names', () => {
  it('names each source that has a row, the filings first, and no source that has none', () => {
    expect(sourcesOf(whatIsNew([awarded(), bought()]))).toEqual(['Filings: SEC', 'Contracts: USAspending']);
    expect(sourcesOf(whatIsNew([bought()]))).toEqual(['Filings: SEC']);
    expect(sourcesOf(whatIsNew([awarded()]))).toEqual(['Contracts: USAspending']);
    expect(sourcesOf([])).toEqual([]);
  });
});
