/** Sample inputs for the Telegram reads, at real Sydney times. The companies and figures are invented. */
import type { InstrumentMove, ThemeMove, WorldSnapshot } from '@/lib/world/compute';
import type { WorldRegion } from '@/lib/world/instruments';
import { currentEdition, type Inputs, type Scan } from '../briefing-edition';
import { composeRead } from '../daily-read';

export const APP = 'https://lyra.example.test';
/** 8:00am in Sydney (daylight saving, UTC+11) on a date; midday and evening are 4 and 10 hours later. */
export const eightAm = (date: string) => Date.parse(`${date}T00:00:00Z`) - 3 * 3_600_000;
export const HOUR = 3_600_000;

type Exchange = [symbol: string, label: string, region: WorldRegion, day: number, week: number];
const EXCHANGES: Exchange[] = [
  ['^AXJO', 'ASX 200', 'australia', -0.3, 0.8],
  ['^AXIJ', 'ASX 200 tech', 'australia', -1.1, 1.9],
  ['^GSPC', 'S&P 500', 'us', 0.6, 1.4],
  ['^NDX', 'Nasdaq 100', 'us', 0.9, 2.1],
  ['^DJI', 'Dow Jones', 'us', 0.2, 0.7],
  ['^RUT', 'Russell 2000', 'us', 1.3, 2.6],
  ['^SOX', 'US semiconductors (SOX)', 'us', 1.8, 3.9],
  ['^STOXX', 'STOXX Europe 600', 'europe', 0.4, 0.9],
  ['^FTSE', 'FTSE 100', 'europe', 0.2, 0.3],
  ['^GDAXI', 'DAX', 'europe', 0.7, 1.2],
  ['^FCHI', 'CAC 40', 'europe', 0.1, -0.4],
  ['^N225', 'Nikkei 225', 'asia', -0.8, -1.5],
  ['^HSI', 'Hang Seng', 'asia', -0.4, 0.6],
  ['^KS11', 'KOSPI', 'asia', -0.5, -0.9],
  ['^TWII', 'Taiex', 'asia', 0.3, 1.1],
  ['000001.SS', 'Shanghai Composite', 'asia', -0.2, 0.2],
];

export const move = (symbol: string, label: string, region: WorldRegion, change1d: number | null, change5d: number | null, session: string, more: Partial<InstrumentMove> = {}): InstrumentMove => ({
  symbol,
  label,
  region,
  market: region,
  kind: 'index',
  tech: false,
  smallCap: symbol === '^RUT',
  last: 100,
  session,
  trading: false,
  unit: 'percent',
  change1d,
  change5d,
  change20d: null,
  fromHigh: null,
  flags: [],
  ...more,
});

const theme = (id: string, label: string, avg5d: number, count = 6, down5d = 1): ThemeMove => {
  const one = move('AAA', 'One', 'us', 1, avg5d, '2026-12-18', { kind: 'stock' });
  return { id, label, avg5d, count, down5d, worst: one, best: one, funds: [] };
};

/** The board: every exchange last traded on `session`, but for the ones named in `other`. */
export function board(session: string, other: Record<string, Partial<InstrumentMove>> = {}): WorldSnapshot {
  const moves = EXCHANGES.map(([symbol, label, region, day, week]) => move(symbol, label, region, day, week, session, other[symbol]));
  moves.push(move('ES=F', 'S&P 500 futures', 'us', 0.2, null, session, { kind: 'future', ...other['ES=F'] }));
  return {
    asOf: `${session}T21:00:00Z`,
    moves,
    missing: [],
    regions: [],
    techPulse: {} as WorldSnapshot['techPulse'],
    notable: [],
    themes: [theme('chips', 'Semiconductors', 3.9), theme('robotics', 'Robotics', 5.2, 5, 3), theme('uranium', 'Uranium', 2.2), theme('software', 'Software', -1.7, 8, 6)],
  };
}

const bar = (symbol: string, candle_time: string, close: number): Scan => ({ symbol, candle_time, signal_status: 'no_setup', signal_score: 40, raw_payload: { close } });

/** A full Monday: something in every section. */
export function monday(): Inputs {
  const story = (hoursAgo: number, headline: string, symbols: string[], path: string, source = 'Example Wire') => ({
    headline,
    source,
    url: `https://news.example.test/${path}`,
    at: new Date(eightAm('2026-12-21') - hoursAgo * HOUR).toISOString(),
    symbols,
  });
  return {
    world: board('2026-12-18'),
    headlines: [
      story(3, 'Kestrel Micro signs a five-year supply deal with a European carmaker', ['KSTL'], 'kestrel'),
      story(9, 'Chip equipment makers win relief from new export rules', [], 'chips'),
      story(12, 'Orrin Devices to buy a sensor business for US$420M', ['ORDV'], 'orrin'),
      story(20, 'Data centre builders turn to small gas turbines as grid waits grow', [], 'power'),
    ],
    scans: [bar('KSTL', '2026-12-18T20:30:00Z', 52.4), bar('BWCL', '2026-12-18T20:30:00Z', 118.2), bar('NVRB', '2026-12-18T20:30:00Z', 41.9)],
    prior: [bar('KSTL', '2026-12-17T20:30:00Z', 49.2), bar('BWCL', '2026-12-17T20:30:00Z', 119.1), bar('NVRB', '2026-12-17T20:30:00Z', 42.3)],
    holdings: ['KSTL', 'BWCL'],
    watched: [{ symbol: 'NVRB', target_price: 41 }],
    companies: [
      ['KSTL', 'Kestrel Micro'],
      ['BWCL', 'Brightwater Cloud'],
      ['NVRB', 'Norvale Robotics'],
      ['ORDV', 'Orrin Devices'],
    ].map(([symbol, company_name]) => ({ symbol: symbol!, company_name: company_name!, industry: null })),
    earnings: [{ symbol: 'BWCL', date: '2026-12-23', source: null }],
    events: [],
    calendar: [],
    ipos: [{ symbol: 'QRYL', company_name: 'Quarry Labs', ipo_date: '2026-12-18', exchange: 'NYSE', status: 'priced', offer_price: '18' }],
    awards: [],
    filings: [],
    reports: [],
    asx: [],
    smallCaps: [
      { symbol: 'PNNY', name: 'Pennyworth Labs', changePct: 14.2, session: '2026-12-18', reason: { kind: 'headline', text: 'Pennyworth Labs wins approval for its home blood test', source: 'Example Wire', url: 'https://news.example.test/penny', at: '2026-12-20T14:00:00Z' } },
      { symbol: 'TLWS', name: 'Tallow Systems', changePct: -11.6, session: '2026-12-18', reason: null },
    ],
    largeCaps: [
      { symbol: 'ORDV', name: 'Orrin Devices', changePct: 6.1, session: '2026-12-18', reason: null },
      { symbol: 'LMNA', name: 'Lumen Arc', changePct: -4.4, session: '2026-12-18', reason: null },
    ],
    govContracts: {
      covers: 'Defense is left out: its contracts appear about 90 days late.',
      items: [
        { id: 'new-1', date: '2026-12-17', agency: 'Department of Energy', recipient: 'Harrow Grid Services', symbol: null, amountUsd: 148_000_000, purpose: 'Grid control software', url: 'https://www.usaspending.gov/award/ONE' },
        { id: 'new-2', date: '2026-12-16', agency: 'NASA', recipient: 'Orrin Devices', symbol: 'ORDV', amountUsd: 62_400_000, purpose: 'Flight sensors', url: 'https://www.usaspending.gov/award/TWO' },
      ],
    },
    themeRanks: [
      { id: 'robotics', label: 'Robotics', avg5d: 5.2, count: 5, down5d: 3, rank: 1, rankWeekAgo: 8 },
      { id: 'chips', label: 'Semiconductors', avg5d: 3.9, count: 6, down5d: 1, rank: 2, rankWeekAgo: 1 },
      { id: 'uranium', label: 'Uranium', avg5d: 2.2, count: 6, down5d: 1, rank: 3, rankWeekAgo: 4 },
      { id: 'software', label: 'Software', avg5d: -1.7, count: 8, down5d: 6, rank: 4, rankWeekAgo: 2 },
    ],
    previous: new Set(),
  };
}

/** Nothing on file but the exchanges. */
export const quiet = (world: WorldSnapshot | null): Inputs => ({ world, headlines: [], scans: [], awards: [], filings: [], reports: [], asx: [], previous: new Set() });

export const read = (ms: number, input: Inputs) => composeRead(currentEdition(ms)!, ms, input, APP);

/** Monday at midday: Sydney, Tokyo and Seoul are open, Hong Kong is not yet. */
export const mondayNoon = () => ({
  ...monday(),
  world: board('2026-12-18', {
    '^AXJO': { trading: true, session: '2026-12-21', change1d: 0.5 },
    '^AXIJ': { trading: true, session: '2026-12-21', change1d: 1.2 },
    '^N225': { trading: true, session: '2026-12-21', change1d: 0.9 },
    '^KS11': { trading: true, session: '2026-12-21', change1d: 0.4 },
  }),
});

/** Monday at 6pm: Sydney and Tokyo have closed, Hong Kong is still open, New York opens overnight. */
export const mondayEvening = () => ({
  ...monday(),
  world: board('2026-12-18', {
    '^AXJO': { session: '2026-12-21', change1d: 0.7 },
    '^AXIJ': { session: '2026-12-21', change1d: 1.5 },
    '^N225': { session: '2026-12-21', change1d: 1.1 },
    '^KS11': { session: '2026-12-21', change1d: 0.6 },
    '^TWII': { session: '2026-12-21', change1d: 0.8 },
    '000001.SS': { session: '2026-12-21', change1d: -0.1 },
    '^HSI': { trading: true, session: '2026-12-21', change1d: -0.6 },
    'ES=F': { trading: true, session: '2026-12-21', change1d: 0.3 },
  }),
});

/** What Tokyo and Shanghai did on 25 December, when most other exchanges were shut. */
export const CHRISTMAS = {
  '^N225': { session: '2026-12-25', change1d: 0.4 },
  '^TWII': { session: '2026-12-25', change1d: 0.2 },
  '000001.SS': { session: '2026-12-25', change1d: -0.3 },
};
