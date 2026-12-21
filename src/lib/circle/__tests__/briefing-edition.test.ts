import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildWorldSnapshot, type DailyBars, type InstrumentMove, type WorldSnapshot } from '@/lib/world/compute';
import { WORLD_INSTRUMENTS } from '@/lib/world/instruments';
import { sessionLabel as on } from '@/lib/world/text';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';
import { fakeTelegram } from '@/lib/notifications/__tests__/fake-telegram';
import { sendTelegramMessage } from '@/lib/notifications/telegram';
import { currentEdition, type Inputs, type Scan } from '../briefing-edition';
import { composeRead, MESSAGE_CHARS, usOpen, visibleLength } from '../daily-read';
import { sendEdition } from '../send-edition';
import { loadAccountReaders } from '../account-reads';

// Absolute instants only. Wed 16 Dec 2026 in Sydney: 8:00, 12:00 and 18:00 (AEDT, UTC+11).
const morning = Date.parse('2026-12-15T21:00:00Z');
const noon = morning + 4 * 3600_000;
const night = noon + 6 * 3600_000;
const app = 'https://example.test';

// A world board: every instrument but the robotics shares, which three hand-made moves stand in for.
const DAYS = Array.from({ length: 70 }, (_, i) => Date.parse('2026-10-07T12:00:00Z') / 1000 + i * 86_400);
function bars(symbol: string): DailyBars {
  const seed = [...symbol].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
  const drift = ((seed % 13) - 6) / 100;
  const jump = ((seed % 9) - 4) * 0.6;
  const closes = DAYS.map((_, i) => 100 * (1 + (drift * i) / 70));
  closes[closes.length - 1] = closes[closes.length - 2]! * (1 + jump / 100);
  return { closes, times: DAYS, timezone: 'UTC', period: null };
}
const BOARD = WORLD_INSTRUMENTS.filter((i) => !(i.kind === 'stock' && (i.themes ?? []).includes('robotics')));
const crafted = [-1, -2, 12].map(
  (change5d, i) =>
    ({
      change5d,
      session: '2026-12-15',
      label: ['One', 'Two', 'Three'][i],
      symbol: ['AAA', 'BBB', 'CCC'][i],
      kind: 'stock',
      themes: ['robotics'],
      region: 'us',
      market: 'US',
      tech: true,
      smallCap: false,
      last: 11,
      trading: false,
      unit: 'percent',
      change1d: null,
      change20d: null,
      fromHigh: null,
      flags: [],
    }) as InstrumentMove,
);
// Built once: it is the slowest thing in this file, and nothing changes it.
const snapshot = buildWorldSnapshot(new Map(BOARD.map((i) => [i.symbol, bars(i.symbol)])), morning, BOARD);
const world = (): WorldSnapshot => ({ ...snapshot, moves: [...snapshot.moves, ...crafted] });

const LATEST = '2026-12-15T20:30:00Z';
const BEFORE = '2026-12-14T20:30:00Z';
const bar = (candle_time: string, symbol: string, signal_status: string, signal_score: number, close: number, low = 20, volume = 1): Scan => ({
  symbol,
  candle_time,
  signal_status,
  signal_score,
  raw_payload: { close, distance_from_60_period_low: low, volume_ratio: volume },
});
const scans = [
  bar(LATEST, 'KSTL', 'watchlist_setup', 71, 48.2, 2.8, 2.1),
  bar(LATEST, 'BWCL', 'no_setup', 41, 120),
  bar(LATEST, 'ORDV', 'strong_setup', 84, 30, 1.2, 2.4),
  bar(LATEST, 'LMNA', 'watchlist_setup', 58, 20, 4.1, 1),
  bar(LATEST, 'TLWS', 'watchlist_setup', 66, 33),
  bar(LATEST, 'NVRB', 'no_setup', 50, 42.72),
  bar(LATEST, 'QLMM', 'no_setup', 30, 15),
  bar(LATEST, 'PNNY', 'no_setup', 20, 3.1),
  bar(LATEST, 'FARR', 'strong_setup', 60, 50, 5.01, 3),
];
const prior = [
  bar(BEFORE, 'KSTL', 'watchlist_setup', 62, 49.23),
  bar(BEFORE, 'BWCL', 'no_setup', 44, 119),
  bar(BEFORE, 'ORDV', 'watchlist_setup', 70, 29),
  bar(BEFORE, 'LMNA', 'strong_setup', 70, 21),
  bar(BEFORE, 'TLWS', 'watchlist_setup', 58, 32),
  bar(BEFORE, 'NVRB', 'no_setup', 50, 44.2),
  bar(BEFORE, 'QLMM', 'no_setup', 30, 16.6),
  bar(BEFORE, 'PNNY', 'no_setup', 20, 3),
  bar(BEFORE, 'FARR', 'strong_setup', 60, 50),
];
const companies = [
  ['KSTL', 'Kestrel Micro', 'Semiconductors'],
  ['BWCL', 'Brightwater Cloud', 'Software'],
  ['ORDV', 'Orrin Devices', 'Semiconductor Equipment'],
  ['LMNA', 'Lumen Arc', 'Software'],
  ['TLWS', 'Tallow Systems', 'Cybersecurity'],
  ['NVRB', 'Norvale Robotics', 'Robotics'],
  ['QLMM', 'Quillon Memory', 'Semiconductors'],
  ['PNNY', 'Pennyworth Labs', 'Software'],
  ['FARR', 'Farrow Data', 'Software'],
  ...['AAAA', 'BBBB', 'CCCC', 'DDDD', 'EEEE'].map((s) => [s, `${s} Inc`, 'Software']),
].map(([symbol, company_name, industry]) => ({ symbol: symbol!, company_name: company_name!, industry: industry! }));
const headline = {
  headline: 'Robotics & AI partners build a factory',
  source: 'Wire',
  url: 'https://example.test/article?one=1&two=2',
  at: new Date(morning - 3600000).toISOString(),
};

const data = (): Inputs => ({
  world: world(),
  headlines: [headline, { ...headline, headline: 'Kestrel Micro signs a supply deal', source: 'Daily', url: 'https://example.test/kestrel' }],
  previous: new Set(),
  scans,
  prior,
  holdings: ['KSTL', 'BWCL', 'HQB.AX'],
  watched: [
    { symbol: 'NVRB', target_price: 41 },
    { symbol: 'TLWS', target_price: null },
  ],
  companies,
  events: [
    { id: 'e1', kind: 'name_move', subject: 'QLMM', session_date: '2026-12-15', direction: 'down', move_pct: '-9.8', thread_day: 1 },
    { id: 'e2', kind: 'theme_move', subject: 'theme:semiconductors:us', session_date: '2026-12-15', direction: 'down', move_pct: -5.3, thread_day: 3 },
    { id: 'e3', kind: 'scheduled', subject: 'FOMC', session_date: '2026-12-15', direction: null, move_pct: null, thread_day: null },
  ],
  earnings: [
    { symbol: 'BWCL', date: '2026-12-21', source: 'Finnhub earnings and economic calendar' },
    ...['AAAA', 'BBBB', 'CCCC', 'DDDD', 'EEEE'].map((symbol) => ({ symbol, date: '2026-12-28', source: 'Finnhub earnings and economic calendar' })),
    { symbol: 'ZZZZ', date: '2026-12-28', source: null },
  ],
  calendar: [{ event_date: '2026-12-22', title: 'RBA board minutes', importance: 'high', source_name: 'RBA' }],
  ipos: [
    { symbol: 'FHRB', company_name: 'Fernhill Robotics', ipo_date: '2026-12-22', exchange: 'NASDAQ', status: 'unconfirmed', offer_price: null },
    { symbol: 'QRYL', company_name: 'Quarry Labs', ipo_date: '2026-12-11', exchange: 'NYSE', status: 'recent', offer_price: '18' },
  ],
  mood: { fear_greed: 34, label: 'fear' },
  awards: [
    {
      award_date: '2026-08-27',
      source_url: 'https://www.usaspending.gov/award/TEST',
      agency: 'Agency',
      recipient: 'A & B',
      tickers: ['ABC'],
      amount_text: '$6K',
    },
  ],
  reports: [
    {
      form: '8-K',
      filed: '2026-12-14',
      readAt: '2026-12-15',
      symbol: 'ABC',
      name: 'Acme',
      url: 'https://www.sec.gov/Archives/edgar/data/1/doc.htm',
      covers: 'Current report: material agreement',
    },
  ],
  asx: [],
  filings: [
    {
      manager_id: 'coatue-management',
      period_end: '2026-09-30',
      filing_date: '2026-11-16',
      form: '13F-HR',
      cik: '123',
      accession: '0001234567-26-123456',
      options: [],
      positions: [{ symbol: 'TSM', action: 'increase', weight_pct: 7.9, name: 'TSM', cusip: '1234' }],
    },
  ],
});
const render = (ms: number, input: Partial<Inputs> = {}) => composeRead(currentEdition(ms)!, ms, { ...data(), ...input }, app);
// One section of a read, found by its bold heading.
const section = (parts: string[], heading: string) => parts.join('\n\n').split('\n\n').find((s) => s.includes(`<b>${heading}`)) ?? '';
const everything = (parts: string[]) => parts.join('\n\n');

describe('three Sydney reads: when', () => {
  it.each([
    ['2026-12-15', 21, true],
    ['2026-06-20', 22, false],
    ['2026-10-03', 21, false],
    ['2026-04-03', 21, false],
    ['2026-04-05', 22, true],
    ['2026-10-04', 21, true],
  ] as const)('three local slots on and across clock changes %s, the midday one on weekdays only', (date, utc, weekday) => {
    const start = Date.parse(date + 'T00:00Z') + utc * 3600000;
    const day = currentEdition(start)!.date;
    expect([0, 4, 10].map((h) => currentEdition(start + h * 3600000))).toEqual([
      { date: day, slot: 'morning' },
      weekday ? { date: day, slot: 'noon' } : null,
      { date: day, slot: 'evening' },
    ]);
    expect(currentEdition(start + 10 * 60000)?.slot).toBe('morning');
    expect(currentEdition(start + 15 * 60000)).toBeNull();
    expect(currentEdition(start - 60000)).toBeNull();
  });

  it('names the next Wall Street open on the Sydney clock, never one already past', () => {
    expect(usOpen(noon)).toBe('1:30am');
    expect(usOpen(night)).toBe('1:30am');
    expect(usOpen(Date.parse('2026-06-12T08:00:00Z'))).toBe('11:30pm');
    expect(usOpen(Date.parse('2026-12-19T07:00:00Z'))).toBeNull();
  });
});

describe('the morning read', () => {
  const read = render(morning)!;

  it('goes as two messages, markets then your names, each under the limit Telegram counts', () => {
    expect(read.parts).toHaveLength(2);
    expect(read.parts[1]!.startsWith(`<b>☀️ Lyra morning read</b> · ${on('2026-12-16')} · 2 of 2`)).toBe(true);
    for (const part of read.parts) {
      expect(visibleLength(part)).toBeLessThanOrEqual(MESSAGE_CHARS);
      expect(visibleLength(part)).toBeLessThan(4096);
    }
    expect(read.parts[0]).toContain('🌎 <b>United States</b>');
    expect(read.parts[1]).toContain('💼 <b>Your names</b>');
  });

  it('opens with what is worth a look and why, each linked, as a pointer rather than a call', () => {
    const look = section(read.parts, 'Worth a look');
    expect(look.match(/^• /gm)).toHaveLength(3);
    expect(look).toContain(`Brightwater Cloud</a> (BWCL), yours: results ${on('2026-12-21')}`);
    expect(look).toContain('4.2% above the level you set, US$41.00');
    expect(look).toContain('a new strong setup, score 84');
    expect(look).toContain(`${app}/tickers/ORDV`);
  });

  it('covers themes, movers, small caps, shares under US$5 and how Australia compares', () => {
    const themes = section(read.parts, 'Themes over five sessions');
    expect(themes).toContain('Robotics averaged +3.0%');
    expect(themes).toContain('2 of 3 fell');
    expect(themes).toContain('without it, -1.5%');
    expect(section(read.parts, "Lyra's 9 names")).toMatch(/\d up · \d down · median [+-]?\d+\.\d%/);
    expect(section(read.parts, 'Small caps')).toMatch(/small caps (ahead by|behind by|level with)/);
    expect(section(read.parts, 'Under US$5')).toContain('PNNY</a> US$3.10 (+3.3%)');
    expect(section(read.parts, 'How Australia compares')).toMatch(/ASX 200 [+-]?\d+\.\d%: \d+(st|nd|rd|th) of \d+ markets/);
    expect(section(read.parts, 'Macro')).toContain('Mood: fear and greed 34, fear');
    const known = section(read.parts, 'Worth knowing');
    expect(known).toContain(`Semiconductors, US: down 5.3% (${on('2026-12-15')}, 3rd session running)`);
    expect(known).toContain('Quillon Memory</a> (QLMM): down 9.8%');
    expect(known).not.toContain('FOMC');
  });

  it('gives your names, watched levels, setups, deals, government spending, IPOs and dates with their source', () => {
    const yours = section(read.parts, 'Your names');
    expect(yours).toContain('Kestrel Micro</a> (KSTL) · semiconductors');
    expect(yours).toContain('-2.1% · score 62 to 71 · a watch setup');
    expect(yours).toContain('HQB.AX</a>');
    expect(yours).toContain('not in the scan');
    expect(section(read.parts, 'Names you watch')).toContain('4.2% above your level of US$41.00');
    const setups = section(read.parts, 'Setups at the close');
    expect(setups).toContain('⬆️ New strong: <a href="https://example.test/tickers/ORDV">Orrin Devices</a> (ORDV)');
    expect(setups).toContain('📉 Fading: <a href="https://example.test/tickers/LMNA">LMNA</a> 70 to 58');
    expect(section(read.parts, 'Deals and investments')).toContain('material agreement');
    expect(section(read.parts, 'Deals and investments')).toContain('7.9%');
    expect(section(read.parts, 'Government spending')).toContain('US award · 27 Aug 2026');
    expect(section(read.parts, 'Government spending')).toContain('A &amp; B · US$6K');
    const ipos = section(read.parts, 'IPOs');
    expect(ipos).toContain('Fernhill Robotics (FHRB) · NASDAQ, date not yet confirmed');
    expect(ipos).toContain(`Listed ${on('2026-12-11')}: Quarry Labs (QRYL) · NYSE · US$18.00`);
    const dates = section(read.parts, 'Coming up');
    expect(dates).toContain(`${on('2026-12-21')}: <a href="https://example.test/tickers/BWCL">Brightwater Cloud</a> (BWCL) results, yours · Finnhub calendar`);
    expect(dates).toContain(`${on('2026-12-22')}: RBA board minutes · RBA`);
    expect(dates).toContain(`${on('2026-12-28')}: 5 companies Lyra follows report`);
    // The next cash rate decision is always there in the morning, however far off.
    expect(dates).toContain(`${on('2027-02-09')}: RBA cash rate decision, 2:30pm · RBA`);
    expect(section(read.parts, 'In the news')).toContain('?one=1&amp;two=2');
  });

  it('describes and never advises', () => {
    const text = everything(read.parts);
    expect(text).not.toMatch(/[–—]/);
    expect(text).not.toMatch(/\b(buy|sell|target)\b(?!-off)/i);
    expect(text).toContain('Research, not financial advice.');
  });
});

describe('a read only says what it has', () => {
  it('leaves out a section with nothing to say, and sends nothing with nothing to say', () => {
    const quiet = render(morning, { holdings: [], watched: [], ipos: [], awards: [], reports: [], filings: [], events: [], mood: null });
    const text = everything(quiet!.parts);
    for (const heading of ['Your names', 'Names you watch', 'IPOs', 'Government spending', 'Deals and investments', 'Worth knowing', 'Mood:']) {
      expect(text).not.toContain(heading);
    }
    expect(
      composeRead(currentEdition(morning)!, morning, { world: null, headlines: [], scans: [], awards: [], filings: [], reports: [], asx: [], previous: new Set() }, app),
    ).toBeNull();
  });

  it('keeps every message under the limit however many names a reader has', () => {
    const many = Array.from({ length: 40 }, (_, i) => `N${String(i).padStart(3, '0')}`);
    const heavy = render(morning, {
      holdings: many,
      watched: many.map((symbol) => ({ symbol: `W${symbol.slice(1)}`, target_price: 10 })),
      companies: [...companies, ...many.map((symbol) => ({ symbol, company_name: 'A company with a very long registered name indeed', industry: 'Semiconductor equipment and materials' }))],
      headlines: Array.from({ length: 30 }, (_, i) => ({ ...headline, headline: `Headline number ${i} about chips and AI partners`, url: `https://example.test/${i}` })),
    })!;
    for (const part of heavy.parts) expect(visibleLength(part)).toBeLessThanOrEqual(MESSAGE_CHARS);
    expect(section(heavy.parts, 'Your names')).toContain('and 30 more in the app.');
  });

  it('leaves out a muted name everywhere, and repeats nothing a read already showed', () => {
    expect(everything(render(morning, { mutedSymbols: ['KSTL'] })!.parts)).not.toContain('KSTL');
    const first = render(morning)!;
    const again = render(morning, { previous: new Set(first.keys) })!.parts;
    expect(everything(again)).not.toMatch(/partners build|material agreement|7\.9%|US award|Worth knowing/);
    // The next picks take the place of the ones already shown.
    const look = section(again, 'Worth a look');
    expect(look).not.toMatch(/BWCL|NVRB|ORDV/);
    expect(look).toContain('KSTL');
  });

  it('refuses a forged or future link, and an old award', () => {
    const text = everything(
      render(morning, {
        headlines: [
          { ...headline, headline: 'Fake', url: 'javascript:alert(1)' },
          { ...headline, headline: 'Future', at: '2026-12-20', url: 'https://example.test/future' },
        ],
        awards: [{ ...data().awards[0]!, award_date: '2026-01-01' }],
      })!.parts,
    );
    expect(text).not.toMatch(/Fake|>Future<|US award/);
  });
});

describe('the midday and evening reads', () => {
  it('midday: setups near their lows with distances and volume, US futures and the open, no scores', () => {
    const read = render(noon)!;
    expect(read.label).toBe('Lyra midday');
    expect(read.parts).toHaveLength(1);
    const setups = section(read.parts, 'Setups near their lows');
    expect(setups.match(/\/tickers\//g)).toHaveLength(3);
    expect(setups).toContain('2.8% above low');
    expect(setups).toContain('volume 2.1×');
    expect(setups).not.toMatch(/score|FARR/i);
    const us = section(read.parts, 'United States');
    expect(us).toContain('Futures');
    expect(us).toContain('Wall Street opens at 1:30am Sydney.');
    expect(everything(read.parts)).not.toContain('Your names');
  });

  it('evening: themes, how Australia compares, your names before tonight, and US futures only', () => {
    const read = render(night)!;
    expect(read.label).toBe('Lyra evening read');
    expect(section(read.parts, 'Themes over five sessions')).not.toBe('');
    expect(section(read.parts, 'How Australia compares')).not.toBe('');
    expect(section(read.parts, 'Your names before tonight')).toContain('Kestrel Micro</a> (KSTL) · semiconductors: last close -2.1%');
    expect(section(read.parts, 'United States')).not.toContain('close');
    for (const part of read.parts) expect(visibleLength(part)).toBeLessThanOrEqual(MESSAGE_CHARS);
  });

  it('evening: compares only matching sessions of Australian raw closes', () => {
    const asx = ['NXT.AX', 'GMG.AX'].map((symbol) => ({
      symbol,
      valid: true,
      exchange: 'ASX',
      currency: 'AUD',
      name: symbol,
      sessionDate: '2026-12-16',
      source: 'EODHD · ASX',
      price: 21,
      previousClose: 20,
      changePercent: null,
    }));
    expect(everything(render(night, { asx })!.parts)).toContain('NXT</a> +5.0%');
    asx[0]!.sessionDate = '2026-12-15';
    expect(everything(render(night, { asx })!.parts)).not.toContain('EODHD');
  });
});

function setup() {
  const pref = {
    user_id: 'only',
    frequency: 'briefings_only',
    timezone: 'Australia/Sydney',
    mute_all: false,
    telegram_enabled: true,
    quiet_hours_enabled: true,
    quiet_start: '23:00:00',
    quiet_end: '06:00:00',
    alert_mode: 'custom',
  };
  const fixtures = data();
  const tables: Record<string, Row[]> = {
    notification_channels: ['only', 'ordinary'].map((user_id, i) => ({
      user_id,
      channel_type: 'telegram',
      is_active: true,
      is_verified: true,
      destination: String(41 + i),
    })),
    telegram_chat_proofs: [
      { user_id: 'only', chat_id: '41' },
      { user_id: 'ordinary', chat_id: '42' },
    ],
    user_alert_preferences: [pref, { ...pref, user_id: 'ordinary', frequency: 'hourly' }],
    stock_signals: [...scans, ...prior].map((s) => ({ ...s, timeframe: '1h' })),
    portfolio_positions: [
      ...fixtures.holdings!.map((symbol) => ({ user_id: 'only', symbol, is_active: true })),
      { user_id: 'ordinary', symbol: 'SECRET', is_active: true },
    ],
    watchlist_items: fixtures.watched!.map((w) => ({ user_id: 'only', is_active: true, ...w })),
    stock_tickers: companies.map((c) => ({ ...c, is_active: true })),
    company_events: fixtures.earnings!.map((e) => ({ ticker: e.symbol, symbol: null, event_type: 'earnings', event_date: e.date, source_name: e.source })),
  };
  const io = {
    client: fakeSupabase(tables),
    now: () => noon,
    app,
    send: vi.fn().mockResolvedValue({ status: 'sent' }),
    filings: vi.fn().mockResolvedValue([]),
    asx: vi.fn().mockResolvedValue([]),
    world: vi.fn().mockResolvedValue(world()),
    headlines: vi.fn().mockResolvedValue([headline]),
  };
  return { tables, io, pref };
}

describe('through the real sender', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('delivers a morning read whole and formatted when its HTML is longer than one Telegram message', async () => {
    const { tables, io } = setup();
    // What the scan and the event recorder add on a busy day: linked names, long as HTML and short to read.
    tables.market_events = data().events!.map((e) => ({ ...e, detected_at: new Date(morning - 3600_000).toISOString() }));
    tables.stock_signals!.push(
      ...['AAAA', 'BBBB', 'CCCC', 'DDDD', 'EEEE'].flatMap((symbol, i) => [
        { ...bar(LATEST, symbol, 'no_setup', 40, 4 + i * 0.1), timeframe: '1h' },
        { ...bar(BEFORE, symbol, 'no_setup', 40, 4.5), timeframe: '1h' },
      ]),
    );
    const telegram = fakeTelegram();
    vi.stubGlobal('fetch', telegram.fetch);
    vi.stubEnv('TELEGRAM_BOT_TOKEN', '123456:test-token-never-real');
    // The site's own address: every linked name costs this much HTML and none of the text.
    const live = { ...io, now: () => morning, app: 'https://lyra.vivacityai.com.au', send: sendTelegramMessage };
    expect(await sendEdition(live)).toBe('sent');
    expect(telegram.bodies.some((body) => body.text.length > 4096)).toBe(true);
    expect(telegram.delivered).toEqual(telegram.bodies);
    expect(telegram.delivered.every((body) => body.parse_mode === 'HTML')).toBe(true);
    expect(tables.notification_deliveries).toMatchObject([{ status: 'sent', error_message: null }]);
  });
});

describe('private delivery', () => {
  it('claims each window atomically across concurrent invocations and the later retry', async () => {
    const { tables, io } = setup();
    for (const slot of [morning, noon, night]) {
      io.now = () => slot;
      expect((await Promise.all([sendEdition(io), sendEdition(io)])).sort()).toEqual(['already_claimed', 'sent']);
      io.now = () => slot + 600000;
      expect(await sendEdition(io)).toBe('already_claimed');
    }
    expect(new Set(io.send.mock.calls.map((args) => args[0]))).toEqual(new Set(['41']));
    expect(io.asx).toHaveBeenCalledTimes(2);
    expect(tables.notification_deliveries).toHaveLength(3);
    expect((await loadAccountReaders(io.client, noon, 'morning')).some((r) => r.userId === 'only')).toBe(false);
  });

  it('sends a long read in order with the buttons under the last part, and only its own reader’s names', async () => {
    const { tables, io } = setup();
    io.now = () => morning;
    expect(await sendEdition(io)).toBe('sent');
    const calls = io.send.mock.calls;
    expect(calls.length).toBeGreaterThanOrEqual(2);
    const event = tables.notification_events![0]!;
    expect(calls.map((args) => args[2])).toEqual(calls.map((_, i) => `${event.id}:telegram${i ? `:${i + 1}` : ''}`));
    expect(calls.slice(0, -1).every((args) => !('replyMarkup' in args[3]))).toBe(true);
    expect(calls.at(-1)![3].replyMarkup).toBeDefined();
    const sent = calls.map((args) => String(args[1])).join('\n');
    expect(sent).toContain('Kestrel Micro');
    expect(sent).not.toContain('SECRET');
    expect(String(event.body)).toContain('Your names');
  });

  it('never reads this week\'s whole-of-government contracts into the government spending lines', async () => {
    const { io, tables } = setup();
    const award = data().awards[0]!;
    tables.gov_awards = [{ ...award, kind: 'new_contract', recipient: 'Mozzarella Makers', award_date: '2026-12-31' }];
    io.now = () => morning;
    expect(await sendEdition(io)).toBe('sent');
    expect(io.send.mock.calls.map((args) => String(args[1])).join('\n')).not.toContain('Mozzarella');
  });

  it('stops at a part that fails, keeping the claim', async () => {
    const { io } = setup();
    io.now = () => morning;
    io.send.mockResolvedValueOnce({ status: 'failed' });
    await expect(sendEdition(io)).rejects.toThrow();
    expect(io.send).toHaveBeenCalledOnce();
    expect(await sendEdition(io)).toBe('already_claimed');
  });

  it.each([
    [0, 'part 1 of 2: telegram sendMessage 429: Too Many Requests'],
    [1, 'part 2 of 2, after 1 sent: telegram sendMessage 429: Too Many Requests'],
  ])('records which part failed and why, after %i sent', async (sentFirst, reason) => {
    const { tables, io } = setup();
    io.now = () => morning;
    for (let i = 0; i < sentFirst; i += 1) io.send.mockResolvedValueOnce({ status: 'sent' });
    io.send.mockResolvedValueOnce({ status: 'failed', errorMessage: 'telegram sendMessage 429: Too Many Requests' });
    await expect(sendEdition(io)).rejects.toThrow('check_delivery');
    expect(tables.notification_deliveries).toMatchObject([{ status: 'failed', error_message: reason, delivered_at: null }]);
  });

  it.each([
    { mute_all: true },
    { alert_mode: 'muted' },
    { telegram_enabled: false },
    { muted_until: '2027-01-01' },
    { quiet_end: '13:00:00' },
    { frequency: 'hourly' },
  ])('honours %j before any source call', async (patch) => {
    const { pref, io } = setup();
    Object.assign(pref, patch);
    expect(await sendEdition(io)).toBe('paused');
    expect(io.world).not.toHaveBeenCalled();
    expect(io.send).not.toHaveBeenCalled();
  });

  it('rechecks proof after collecting data', async () => {
    const { tables, io } = setup();
    io.world.mockImplementation(async () => {
      tables.telegram_chat_proofs = [];
      return world();
    });
    expect(await sendEdition(io)).toBe('paused');
    expect(io.send).not.toHaveBeenCalled();
  });

  it('keeps the claim even if delivery is ambiguous', async () => {
    const { io } = setup();
    io.send.mockResolvedValue({ status: 'failed' });
    await expect(sendEdition(io)).rejects.toThrow();
    expect(await sendEdition(io)).toBe('already_claimed');
    expect(io.send).toHaveBeenCalledOnce();
  });
});
