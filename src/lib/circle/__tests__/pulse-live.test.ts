import { describe, expect, it } from 'vitest';
import { plainDescription, type NewContractList } from '@/lib/ingestion/new-contracts';
import type { CapGroup, CapMover } from '@/lib/market/cap-movers';
import { visibleText } from '@/lib/notifications/telegram-templates';
import type { ThemeRanks } from '@/lib/world/theme-ranks';
import { govContracts, livePulse, type PulseReaders } from '../pulse-live';
import { marketInputs, type LiveSources } from '../read-sources';
import { board, eightAm, monday, read } from './read-fixtures';

// 8:00am Sydney on Mon 21 Dec 2026. Friday 18 Dec is the last finished US session.
const MS = eightAm('2026-12-21');

const mover = (symbol: string, name: string, dayPct: number, more: Partial<CapMover> = {}): CapMover => ({ symbol, name, dayPct, session: '2026-12-18', trading: false, newsRead: true, headline: null, ...more });

const SMALL: CapGroup = {
  status: 'ok',
  session: '2026-12-18',
  read: 8,
  of: 8,
  movers: [
    mover('PNNY', 'Pennyworth Labs, Inc.', 14.2, { headline: { headline: 'Pennyworth Labs wins approval for its home blood test', source: 'Example Wire', url: 'https://news.example.test/penny', at: '2026-12-20T14:00:00Z' } }),
    mover('TLWS', 'Tallow Systems Corp', -11.6),
  ],
};
const LARGE: CapGroup = { status: 'ok', session: '2026-12-18', read: 30, of: 30, checkedOn: '2026-12-01', movers: [mover('ORDV', 'Orrin Devices Inc', 6.1, { newsRead: false }), mover('LMNA', 'Lumen Arc plc', -4.4)] };

const LONG = 'Engineering, installation and ten years of support for the control software that balances supply across three regional grids';
const CONTRACTS: NewContractList = {
  status: 'ok',
  coverage: 'The long form.',
  coverageShort: 'Defense is left out: its contracts appear about 90 days late.',
  contracts: [
    { id: 'new-1', agency: 'Department of Energy', recipient: 'Harrow Grid Services', amountUsd: 148_000_000, awardedOn: '2026-12-17', description: 'Grid control  software ', sourceUrl: 'https://www.usaspending.gov/award/ONE', tickers: [], amountText: 'US$148M', readAt: '2026-12-20T00:00:00Z' },
    { id: 'new-2', agency: 'NASA', recipient: 'Orrin Devices', amountUsd: 62_400_000, awardedOn: '2026-12-16', description: '  ', sourceUrl: 'https://www.usaspending.gov/award/TWO', tickers: ['ORDV', 'ORDV.B'], amountText: 'US$62.4M', readAt: '2026-12-20T00:00:00Z' },
  ],
};

const THEMES: ThemeRanks = {
  status: 'ok',
  asOf: '2026-12-21',
  usAsOf: '2026-12-18',
  themes: [
    { theme: 'robotics', label: 'Robotics', rankNow: 1, rankWeekAgo: 8, newInTopFive: true, avg5d: 5.2, count: 5, down5d: 3 },
    { theme: 'chips', label: 'Semiconductors', rankNow: 2, rankWeekAgo: 1, newInTopFive: false, avg5d: 3.9, count: 6, down5d: 1 },
  ],
};

const readers = (over: Partial<PulseReaders> = {}): PulseReaders => ({ movers: async () => ({ small: SMALL, large: LARGE }), contracts: async () => CONTRACTS, themes: async () => THEMES, ...over });

describe('the live figures behind the reads', () => {
  it('hands each reader’s answer over in the shape the reads take, and works nothing out', async () => {
    const pulse = await livePulse(null, {}, readers())(MS);
    expect(pulse.smallCaps).toEqual([
      { symbol: 'PNNY', name: 'Pennyworth Labs', changePct: 14.2, session: '2026-12-18', trading: false, newsRead: true, news: { text: 'Pennyworth Labs wins approval for its home blood test', source: 'Example Wire', url: 'https://news.example.test/penny', at: '2026-12-20T14:00:00Z' } },
      { symbol: 'TLWS', name: 'Tallow Systems', changePct: -11.6, session: '2026-12-18', trading: false, newsRead: true, news: null },
    ]);
    // A name whose news could not be read keeps saying so: no headline there is not "no news found".
    expect(pulse.largeCaps!.map((m) => [m.symbol, m.name, m.newsRead])).toEqual([
      ['ORDV', 'Orrin Devices', false],
      ['LMNA', 'Lumen Arc', true],
    ]);
    expect(pulse.govContracts!.covers).toBe('Defense is left out: its contracts appear about 90 days late.');
    const [one, two] = pulse.govContracts!.items;
    expect(one).toMatchObject({ id: 'new-1', date: '2026-12-17', agency: 'Department of Energy', recipient: 'Harrow Grid Services', symbol: null, amountUsd: 148_000_000, url: 'https://www.usaspending.gov/award/ONE' });
    // A purpose is tidied, an empty one is left out, and a long one is cut at a whole word and marked.
    expect(one!.purpose).toBe('Grid control software');
    expect(two).toMatchObject({ symbol: 'ORDV', purpose: null, date: '2026-12-16' });
    const long = govContracts({ ...CONTRACTS, contracts: [{ ...CONTRACTS.contracts[0]!, description: LONG }] })!.items[0]!.purpose!;
    expect(long).toBe('Engineering, installation and ten years of support for the control software that balances supply...');
    expect(long.length).toBeLessThanOrEqual(100);
    // A record that says nothing about what was bought is given a stand-in sentence by its reader. It is not a purpose.
    const silent = govContracts({ ...CONTRACTS, contracts: [{ ...CONTRACTS.contracts[0]!, description: plainDescription('', undefined) }] })!.items[0]!;
    expect(silent.purpose).toBeNull();
    expect(pulse.themeRanks).toEqual([
      { id: 'robotics', label: 'Robotics', avg5d: 5.2, count: 5, down5d: 3, rank: 1, rankWeekAgo: 8 },
      { id: 'chips', label: 'Semiconductors', avg5d: 3.9, count: 6, down5d: 1, rank: 2, rankWeekAgo: 1 },
    ]);
    // The day the themes run to is the read's to say, from the US shares on its own board.
    expect(pulse.themesTo).toBeUndefined();
    // How old the ranks' US figures are goes with them: the newest US close, not the newest close anywhere.
    expect(pulse.themesAsOf).toBe('2026-12-18');
  });

  it('passes the read’s own clock and time limit to the company moves', async () => {
    const seen: Array<{ now: number; deadlineMs?: number }> = [];
    const days: string[] = [];
    const pulse = livePulse(null, { deadlineMs: 8_000 }, readers({
      movers: async (_db, options) => {
        seen.push(options);
        return { small: SMALL, large: LARGE };
      },
      contracts: async (_db, now) => {
        days.push(now.toISOString());
        return CONTRACTS;
      },
    }));
    await pulse(MS);
    expect(seen).toEqual([{ now: MS, deadlineMs: 8_000 }]);
    expect(days).toEqual([new Date(MS).toISOString()]);
  });

  it('lets each reader fail alone', async () => {
    const down = Promise.reject.bind(Promise, new Error('down')) as () => Promise<never>;
    const noMovers = await livePulse(null, {}, readers({ movers: down }))(MS);
    expect(noMovers).toMatchObject({ smallCaps: null, largeCaps: null });
    expect(noMovers.govContracts!.items).toHaveLength(2);
    expect(noMovers.themeRanks).toHaveLength(2);
    // One group out of time, the other read.
    const half = await livePulse(null, {}, readers({ movers: async () => ({ small: { status: 'unavailable' }, large: LARGE }) }))(MS);
    expect(half.smallCaps).toBeNull();
    expect(half.largeCaps).toHaveLength(2);
    const bare = await livePulse(null, {}, readers({ contracts: async () => ({ status: 'unavailable' }), themes: down }))(MS);
    expect(bare).toMatchObject({ govContracts: null, themeRanks: null, themesAsOf: null });
    expect(bare.smallCaps).toHaveLength(2);
    // Read, and nothing in it: no empty section.
    const empty = await livePulse(null, {}, readers({ movers: async () => ({ small: { ...SMALL, movers: [] }, large: LARGE }), themes: async () => ({ status: 'ok', asOf: '2026-12-21', usAsOf: '2026-12-18', themes: [] }) }))(MS);
    expect(empty).toMatchObject({ smallCaps: null, themeRanks: null });
  });

  it('with no database, still reads what needs none and leaves the rest out without throwing', async () => {
    const asked: string[] = [];
    const pulse = await livePulse(null, {}, readers({
      // The real readers catch a database that cannot be reached. These two try it the way they do.
      movers: async (db) => {
        try {
          db.from('news_items');
        } catch {
          asked.push('movers');
        }
        return { small: SMALL, large: LARGE };
      },
      contracts: async (db) => {
        db.from('gov_awards');
        return CONTRACTS;
      },
    }))(MS);
    expect(asked).toEqual(['movers']);
    expect(pulse.smallCaps).toHaveLength(2);
    expect(pulse.govContracts).toBeNull();
    expect(pulse.themeRanks).toHaveLength(2);
  });

  it('feeds a morning read its company, contract and theme sections, with a headline as "In the news"', async () => {
    const pulse = await livePulse(null, {}, readers())(MS);
    const { smallCaps: _s, largeCaps: _l, govContracts: _g, themeRanks: _t, ...rest } = monday();
    const without = visibleText(read(MS, rest)!.html);
    // The themes' averages are on the board already. What the live figures add is each theme's place a week ago.
    expect(without).toContain('Themes on the move\n');
    expect(without).not.toMatch(/Pennyworth|Government spending|Large caps|a week ago/);
    // A reader with no holdings: with holdings, their own moves lead and take the room of a company section's second line.
    const words = visibleText(read(MS, { ...rest, ...pulse, holdings: [] })!.html);
    expect(words).toContain('Pennyworth Labs +14.2% · In the news: Pennyworth Labs wins approval');
    expect(words).toContain('Large caps\n');
    expect(words).toContain('Orrin Devices +6.1%');
    // Its news could not be read, so the read does not claim there was none.
    expect(words).not.toContain('Orrin Devices +6.1%: no news found');
    expect(words).toContain('Government spending\n');
    expect(words).toContain('Harrow Grid Services');
    expect(words).toContain('Themes on the move\n');
    expect(words).toMatch(/Robotics \+5\.2%[^\n]*8th a week ago/);
    expect(words).not.toMatch(/because|after the news|on news of/i);
  });
});

describe('theme ranks whose US figures are older than the board', () => {
  // The recorded closes the ranks come from can run behind the board, for half an hour after the bell or for good.
  const sources = (usAsOf: string | null, world: LiveSources['world'] = async () => board('2026-12-18')): LiveSources => ({
    client: null,
    world,
    headlines: async () => [],
    filings: async () => [],
    pulse: livePulse(null, {}, readers({ themes: async () => ({ ...THEMES, usAsOf }) })),
  });
  const themesLine = async (io: LiveSources, ms = MS) => {
    const inputs = await marketInputs(io, ms);
    const words = visibleText(read(ms, { ...inputs, scans: [], previous: new Set() })!.html);
    return { ranks: inputs.themeRanks, line: words.split('\n').find((l) => l.includes('over five sessions')) ?? '' };
  };

  it('are left out at the New York close itself, before the US close is recorded', async () => {
    // 8:00am Sydney on Tue 22 Dec is 21:00 UTC on Monday, the bell. The board's US shares run to Monday.
    // Australia and Asia are already recorded for Monday, so the newest close anywhere is Monday too,
    // while the ranks' US names still run to Friday.
    const atTheBell = await themesLine(sources('2026-12-18', async () => board('2026-12-21')), eightAm('2026-12-22'));
    expect(THEMES.status === 'ok' && THEMES.asOf).toBe('2026-12-21');
    expect(atTheBell.ranks).toBeNull();
    // Still a themes line, from the board, with no place a week ago: nothing from Friday is printed as Monday's.
    expect(atTheBell.line).toContain('Robotics +5.2%');
    expect(atTheBell.line).not.toContain('a week ago');
  });

  it('are left out when the recording has stopped', async () => {
    const stale = await themesLine(sources('2026-12-11'));
    expect(stale.ranks).toBeNull();
    expect(stale.line).not.toContain('a week ago');
  });

  it('are kept when their US figures run to the board’s day or past it', async () => {
    for (const usAsOf of ['2026-12-18', '2026-12-21']) {
      const fresh = await themesLine(sources(usAsOf));
      expect(fresh.ranks).toHaveLength(2);
      expect(fresh.line).toContain('was 8th a week ago');
    }
  });

  it('with no board to compare, are kept for five days and no longer', async () => {
    // A board that cannot be read arrives as a failed read, which the inputs turn into no board.
    const unread = async (): Promise<never> => {
      throw new Error('board unread');
    };
    // 8:00am Sydney on Mon 21 Dec: Friday's close is three days old, the Friday before is ten.
    expect((await marketInputs(sources('2026-12-18', unread), MS)).themeRanks).toHaveLength(2);
    expect((await marketInputs(sources('2026-12-11', unread), MS)).themeRanks).toBeNull();
  });

  it('are not sent at all when no US close is recorded', async () => {
    const pulse = await livePulse(null, {}, readers({ themes: async () => ({ ...THEMES, usAsOf: null }) }))(MS);
    expect(pulse).toMatchObject({ themeRanks: null, themesAsOf: null });
  });
});
