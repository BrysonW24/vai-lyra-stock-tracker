import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildWorldSnapshot, type DailyBars, type InstrumentMove, type WorldSnapshot } from '@/lib/world/compute';
import { WORLD_INSTRUMENTS } from '@/lib/world/instruments';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';
import { fakeTelegram } from '@/lib/notifications/__tests__/fake-telegram';
import { sendTelegramMessage } from '@/lib/notifications/telegram';
import { disconnectChat } from '@/lib/notifications/telegram-pairing';
import { visibleText } from '@/lib/notifications/telegram-templates';
import { currentEdition, type Inputs, type Scan } from '../briefing-edition';
import { NOTE_CHARS } from '../morning-note';
import { sendEdition, readWait } from '../send-edition';
import { loadAccountReaders } from '../account-reads';
import owed from '../../../../tests/fixtures/scheduled_read_owed.json';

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
});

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
    world: vi.fn().mockResolvedValue(world()),
    headlines: vi.fn().mockResolvedValue([headline]),
  };
  return { tables, io, pref };
}

/** Everything the reader was sent, in order: the morning read is two messages here. */
const everyWord = (io: { send: { mock: { calls: unknown[][] } } }) => io.send.mock.calls.map((args) => String(args[1])).join('\n\n');

describe('through the real sender', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each([
    ['morning', morning, 2],
    ['midday', noon, 1],
    ['evening', night, 1],
  ])('delivers the %s read whole and formatted, with its two buttons under the last message', async (_, at, parts) => {
    const { tables, io } = setup();
    const telegram = fakeTelegram();
    vi.stubGlobal('fetch', telegram.fetch);
    vi.stubEnv('TELEGRAM_BOT_TOKEN', '123456:test-token-never-real');
    expect(await sendEdition({ ...io, now: () => at, send: sendTelegramMessage })).toBe('sent');
    expect(telegram.bodies).toHaveLength(parts);
    for (const early of telegram.delivered.slice(0, -1)) expect(early).not.toHaveProperty('reply_markup');
    expect(telegram.delivered.slice(-1)).toMatchObject([
      { parse_mode: 'HTML', reply_markup: { inline_keyboard: [[{ text: 'Full read', url: `${app}/updates/read` }, { text: 'Explore themes', url: `${app}/themes` }]] } },
    ]);
    expect(tables.notification_deliveries).toMatchObject(Array(parts).fill({ status: 'sent', error_message: null }));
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
    // One row for each message: two in the morning, one at midday and one in the evening.
    expect(tables.notification_events).toHaveLength(3);
    expect(tables.notification_deliveries).toHaveLength(4);
    expect((await loadAccountReaders(io.client, noon, 'morning')).some((r) => r.userId === 'only')).toBe(false);
  });

  it('names only its own reader’s companies, and keeps the body it sent within the limit', async () => {
    const { tables, io } = setup();
    io.now = () => morning;
    expect(await sendEdition(io)).toBe('sent');
    expect(io.send).toHaveBeenCalledTimes(2);
    const sent = everyWord(io);
    expect(sent).toContain('Brightwater Cloud');
    expect(sent).not.toContain('SECRET');
    const body = String(tables.notification_events![0]!.body);
    expect(body).toContain('Your names');
    for (const [, html] of io.send.mock.calls) expect(visibleText(String(html)).length).toBeLessThanOrEqual(NOTE_CHARS);
  });

  it('never reads this week’s whole-of-government contracts into the message', async () => {
    const { io, tables } = setup();
    tables.gov_awards = [{ kind: 'new_contract', agency: 'NASA', recipient: 'Mozzarella Makers', tickers: [], award_date: '2026-12-31', amount_text: '$42M', source_url: 'https://www.usaspending.gov/award/ONE' }];
    io.now = () => morning;
    expect(await sendEdition(io)).toBe('sent');
    expect(io.send.mock.calls.map((args) => String(args[1])).join('\n')).not.toContain('Mozzarella');
  });

  it('asks for company moves and contracts in the morning only, and goes without them when they fail', async () => {
    const { io } = setup();
    const pulse = vi.fn().mockRejectedValue(new Error('not read'));
    for (const at of [morning, noon, night]) expect(await sendEdition({ ...io, now: () => at, pulse })).toBe('sent');
    expect(pulse).toHaveBeenCalledOnce();
  });

  it('shows a tagged story with the company it names, once', async () => {
    const { tables, io } = setup();
    const story = { headline: 'Brightwater Cloud wins a government contract', source: 'Wire', url: 'https://example.test/bwcl', published_at: new Date(morning - 3600_000).toISOString() };
    tables.news_tag_snapshot = [{ articles: [{ ...story, tickers: ['BWCL', 'NVDA'] }] }];
    tables.news_items = [{ title: story.headline, source: story.source, url: story.url, published_at: story.published_at, created_at: story.published_at }];
    tables.ticker_news_map = [{ ticker: 'NVDA', headline: story.headline, source: story.source, published_at: story.published_at }];
    io.now = () => morning;
    expect(await sendEdition(io)).toBe('sent');
    expect(everyWord(io).match(/example\.test\/bwcl/g)).toHaveLength(1);
  });

  it('records why a read failed, and keeps the claim', async () => {
    const { tables, io } = setup();
    io.now = () => morning;
    io.send.mockResolvedValueOnce({ status: 'failed', errorMessage: 'telegram sendMessage 429: Too Many Requests' });
    await expect(sendEdition(io)).rejects.toThrow('check_delivery');
    expect(tables.notification_deliveries).toMatchObject([{ status: 'failed', error_message: 'telegram sendMessage 429: Too Many Requests', delivered_at: null }]);
    expect(await sendEdition(io)).toBe('already_claimed');
    expect(io.send).toHaveBeenCalledOnce();
  });

  describe('with delivery recovery on', () => {
    const refused = { status: 'failed', failureKind: 'refused_retry', errorMessage: 'telegram sendMessage 429: Too Many Requests' };
    const timedOut = { status: 'failed', failureKind: 'unknown', errorMessage: 'telegram sendMessage timed out after 20000ms' };
    const tenPast = morning + 10 * 60_000;
    const start = () => {
      vi.stubEnv('DELIVERY_RECOVERY', 'on');
      const rig = setup();
      rig.io.now = () => morning;
      return rig;
    };
    afterEach(() => vi.unstubAllEnvs());

    it('sends a refused read once more at ten past, and never a third time', async () => {
      const { tables, io } = start();
      io.send.mockResolvedValueOnce(refused).mockResolvedValueOnce({ status: 'sent', providerMessageId: '88' });
      await expect(sendEdition(io)).rejects.toThrow('check_delivery');
      io.now = () => tenPast;
      expect(await sendEdition(io)).toBe('sent');
      expect(tables.notification_events).toHaveLength(1);
      expect(tables.notification_deliveries).toMatchObject([
        { status: 'failed', error_message: '[refused_retry] telegram sendMessage 429: Too Many Requests', attempt: 1 },
        { status: 'sent', error_message: null, provider_message_id: '88', attempt: 2 },
        // The second message goes out for the first time, once the first has arrived.
        { status: 'sent', error_message: null, attempt: 1 },
      ]);
      expect(await sendEdition(io)).toBe('already_claimed');
      expect(io.send).toHaveBeenCalledTimes(3);
    });

    it('does not follow a reader who sent STOP before ten past', async () => {
      const { io } = start();
      io.send.mockResolvedValueOnce(refused);
      await expect(sendEdition(io)).rejects.toThrow('check_delivery');
      expect(await disconnectChat(io.client, '41', new Date(morning + 60_000))).toBe('only');
      io.now = () => tenPast;
      expect(await sendEdition(io)).toBe('paused');
      expect(io.send).toHaveBeenCalledOnce();
    });

    it('gives up after the second refusal', async () => {
      const { tables, io } = start();
      io.send.mockResolvedValue(refused);
      await expect(sendEdition(io)).rejects.toThrow('check_delivery');
      io.now = () => tenPast;
      await expect(sendEdition(io)).rejects.toThrow('check_delivery');
      expect(await sendEdition(io)).toBe('already_claimed');
      expect(io.send).toHaveBeenCalledTimes(2);
      expect(tables.notification_deliveries.map((row) => row.status)).toEqual(['failed', 'failed']);
    });

    it('never sends again a read that timed out, because it may have arrived', async () => {
      const { tables, io } = start();
      io.send.mockResolvedValueOnce(timedOut);
      await expect(sendEdition(io)).rejects.toThrow('check_delivery');
      io.now = () => tenPast;
      expect(await sendEdition(io)).toBe('already_claimed');
      expect(io.send).toHaveBeenCalledOnce();
      expect(tables.notification_deliveries).toMatchObject([{ status: 'failed', error_message: '[unknown] telegram sendMessage timed out after 20000ms' }]);
    });

    it('treats a failure that does not say its kind as unknown', async () => {
      const { io } = start();
      io.send.mockResolvedValueOnce({ status: 'failed', errorMessage: 'telegram sendMessage 429: Too Many Requests' });
      await expect(sendEdition(io)).rejects.toThrow('check_delivery');
      io.now = () => tenPast;
      expect(await sendEdition(io)).toBe('already_claimed');
    });

    it('lets one of two firings at ten past send the second try', async () => {
      const { io } = start();
      io.send.mockResolvedValueOnce(refused).mockResolvedValue({ status: 'sent', providerMessageId: '90' });
      await expect(sendEdition(io)).rejects.toThrow('check_delivery');
      io.now = () => tenPast;
      expect((await Promise.all([sendEdition(io), sendEdition(io)])).sort()).toEqual(['already_claimed', 'sent']);
      // The refused message, then the read's two messages from one of the firings.
      expect(io.send).toHaveBeenCalledTimes(3);
    });

    it('does not send a third time when the second try was started and never finished', async () => {
      const { tables, io } = start();
      io.send.mockResolvedValueOnce(refused).mockRejectedValueOnce(new Error('the function was stopped'));
      await expect(sendEdition(io)).rejects.toThrow('check_delivery');
      io.now = () => tenPast;
      await expect(sendEdition(io)).rejects.toThrow();
      expect(tables.notification_deliveries[1]).toMatchObject({ status: 'retrying', error_message: '[unknown] second try started, outcome not recorded' });
      expect(await sendEdition(io)).toBe('already_claimed');
      expect(io.send).toHaveBeenCalledTimes(2);
    });

    it('keeps the proof of delivery', async () => {
      const { tables, io } = start();
      io.send.mockResolvedValueOnce({ status: 'sent', providerMessageId: '77' }).mockResolvedValueOnce({ status: 'sent', providerMessageId: '78' });
      expect(await sendEdition(io)).toBe('sent');
      expect(tables.notification_deliveries).toMatchObject([
        { status: 'sent', provider_message_id: '77', attempt: 1 },
        { status: 'sent', provider_message_id: '78', attempt: 1 },
      ]);
    });

    it('says so when the second message is refused, sends neither again, and keeps what it held for the next read', async () => {
      const { tables, io } = start();
      io.send.mockResolvedValueOnce({ status: 'sent', providerMessageId: '77' }).mockResolvedValueOnce(refused);
      await expect(sendEdition(io)).rejects.toThrow('check_delivery');
      expect(tables.notification_deliveries).toMatchObject([{ status: 'sent' }, { status: 'failed', error_message: '[refused_retry] telegram sendMessage 429: Too Many Requests' }]);
      expect(everyWord(io)).toContain('Robotics &amp; AI partners build a factory');
      const kept = (tables.notification_events![0]!.payload as { editionKeys: string[] }).editionKeys;
      expect(kept.join()).not.toContain('example.test/article');
      io.now = () => tenPast;
      expect(await sendEdition(io)).toBe('already_claimed');
      expect(io.send).toHaveBeenCalledTimes(2);
    });

    describe('a morning of three messages', () => {
      // The news and the new listing are in the last message, so what it held is easy to tell.
      const long = () => {
        const rig = start();
        rig.tables.ipos = [{ symbol: 'QRYL', company_name: 'Quarry Labs', ipo_date: '2026-12-15', exchange: 'NYSE', status: 'priced', offer_price: '18' }];
        rig.tables.portfolio_positions = Array.from({ length: 110 }, (_, i) => ({ user_id: 'only', is_active: true, symbol: `H${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}` }));
        return rig;
      };
      const shown = (rig: ReturnType<typeof long>) => (rig.tables.notification_events![0]!.payload as { editionKeys: string[] }).editionKeys.join();

      it('records what all three held when all three arrive', async () => {
        const rig = long();
        expect(await sendEdition(rig.io)).toBe('sent');
        expect(rig.io.send).toHaveBeenCalledTimes(3);
        for (const { symbol } of rig.tables.portfolio_positions as Array<{ symbol: string }>) expect(everyWord(rig.io)).toContain(`<b>${symbol}</b>`);
        expect(String(rig.io.send.mock.calls[2]![1])).toContain('Quarry Labs');
        expect(shown(rig)).toContain('ipo/QRYL');
      });

      it('still sends the third when the second times out, and says that one is unsure', async () => {
        const rig = long();
        rig.io.send.mockResolvedValueOnce({ status: 'sent', providerMessageId: '77' }).mockResolvedValueOnce(timedOut);
        await expect(sendEdition(rig.io)).rejects.toThrow('check_delivery');
        expect(rig.io.send).toHaveBeenCalledTimes(3);
        expect(rig.tables.notification_deliveries.map((row) => row.status)).toEqual(['sent', 'failed', 'sent']);
        expect(shown(rig)).toContain('ipo/QRYL');
      });

      it('stops when the second is refused, and leaves what the third held for the next read', async () => {
        const rig = long();
        rig.io.send.mockResolvedValueOnce({ status: 'sent', providerMessageId: '77' }).mockResolvedValueOnce(refused);
        await expect(sendEdition(rig.io)).rejects.toThrow('check_delivery');
        expect(rig.io.send).toHaveBeenCalledTimes(2);
        expect(shown(rig)).not.toContain('ipo/QRYL');
      });

      it('ends inside the 60-second job however slowly Telegram answers', async () => {
        const rig = long();
        let clock = morning;
        rig.io.now = () => clock;
        rig.io.world.mockImplementation(async () => {
          clock += 14_000;
          return world();
        });
        // Every answer takes both tries and all the time it was given.
        rig.io.send.mockImplementation(async (...args: unknown[]) => {
          clock += 2 * (args[3] as { timeoutMs: number }).timeoutMs;
          return { status: 'sent' };
        });
        await sendEdition(rig.io).catch(() => null);
        expect(clock - morning).toBeLessThanOrEqual(55_000);
      });

      it('sends all three after one slow yes', async () => {
        const rig = long();
        let clock = morning + 14_000;
        rig.io.now = () => clock;
        rig.io.send.mockImplementationOnce(async () => {
          clock += 20_000;
          return { status: 'sent' };
        });
        expect(await sendEdition(rig.io)).toBe('sent');
        expect(rig.io.send).toHaveBeenCalledTimes(3);
      });

      it('does not start a message it has no time for, and says so', async () => {
        const rig = long();
        let clock = morning;
        rig.io.now = () => clock;
        rig.io.send.mockImplementation(async () => {
          clock += 53_000;
          return { status: 'sent' };
        });
        await expect(sendEdition(rig.io)).rejects.toThrow('check_delivery');
        expect(rig.io.send).toHaveBeenCalledOnce();
        expect(rig.tables.notification_deliveries).toMatchObject([{ status: 'sent' }, { status: 'failed', error_message: '[refused_retry] not sent: the read ran out of time' }]);
        expect(shown(rig)).not.toContain('ipo/QRYL');
      });
    });

    it('counts a second message that may have arrived as shown', async () => {
      const { tables, io } = start();
      io.send.mockResolvedValueOnce({ status: 'sent', providerMessageId: '77' }).mockResolvedValueOnce(timedOut);
      await expect(sendEdition(io)).rejects.toThrow('check_delivery');
      expect((tables.notification_events![0]!.payload as { editionKeys: string[] }).editionKeys.join()).toContain('example.test/article');
    });
  });

  it('gives Telegram 20 seconds to answer, less when the read was slow to write', async () => {
    const { io } = setup();
    io.now = () => morning;
    expect(await sendEdition(io)).toBe('sent');
    expect(io.send.mock.calls[0]![3]).toMatchObject({ timeoutMs: 20_000 });

    const slow = setup();
    let asked = 0;
    slow.io.now = () => morning + (asked++ ? 30_000 : 0);
    expect(await sendEdition(slow.io)).toBe('sent');
    expect(slow.io.send.mock.calls[0]![3]).toMatchObject({ timeoutMs: 12_500 });
  });

  it('ends inside the 60-second job even when both tries time out', () => {
    // 14 seconds is a usual morning; 39 is the slowest that still leaves the usual 8 seconds twice.
    for (const elapsed of [0, 7_000, 14_000, 25_000, 39_000]) expect(elapsed + 2 * readWait(elapsed)).toBeLessThanOrEqual(55_000);
    expect(readWait(14_000)).toBe(20_000);
    expect(readWait(50_000)).toBe(8_000);
  });

  it('with recovery off, a refused read is not tried again and its row is as before', async () => {
    const { tables, io } = setup();
    io.now = () => morning;
    io.send.mockResolvedValueOnce({ status: 'failed', failureKind: 'refused_retry', errorMessage: 'telegram sendMessage 429: Too Many Requests' });
    await expect(sendEdition(io)).rejects.toThrow('check_delivery');
    io.now = () => morning + 10 * 60_000;
    expect(await sendEdition(io)).toBe('already_claimed');
    expect(Object.keys(tables.notification_deliveries[0]!)).not.toContain('provider_message_id');
    expect(tables.notification_deliveries[0]).toMatchObject({ error_message: 'telegram sendMessage 429: Too Many Requests' });
  });

  it('shows again what a read that failed to send held, and never what a delivered one held', async () => {
    const { tables, io } = setup();
    tables.ipos = [{ symbol: 'QRYL', company_name: 'Quarry Labs', ipo_date: '2026-12-15', exchange: 'NYSE', status: 'priced', offer_price: '18' }];
    const day = 24 * 3600_000;
    io.now = () => morning;
    io.send.mockResolvedValueOnce({ status: 'failed', errorMessage: 'telegram sendMessage timed out after 8000ms' });
    await expect(sendEdition(io)).rejects.toThrow('check_delivery');
    // The first message failed, so the second was never tried.
    expect(io.send).toHaveBeenCalledOnce();
    // The reader never got it, so the next morning still has the listing to show.
    io.send.mockClear();
    io.now = () => morning + day;
    expect(await sendEdition(io)).toBe('sent');
    expect(everyWord(io)).toContain('Quarry Labs');
    // That one arrived, so the morning after does not repeat it.
    io.send.mockClear();
    io.now = () => morning + 2 * day;
    expect(await sendEdition(io)).toBe('sent');
    expect(everyWord(io)).not.toContain('Quarry Labs');
  });

  it('prices each of the reader’s names in every read, and goes on without prices or the economy when they fail', async () => {
    const { io } = setup();
    const prices = vi.fn().mockRejectedValue(new Error('not read'));
    const economy = vi.fn().mockRejectedValue(new Error('not read'));
    for (const at of [morning, noon, night]) expect(await sendEdition({ ...io, now: () => at, prices, economy })).toBe('sent');
    expect(prices.mock.calls).toEqual(Array(3).fill([['KSTL', 'BWCL', 'HQB.AX', 'NVRB', 'TLWS']]));
    expect(economy).toHaveBeenCalledOnce();
    // The scan's own close stands in, and a name it does not cover says that no price was read.
    expect(everyWord(io)).toContain('US$48.20 · -2.1%');
    expect(everyWord(io)).toContain('<b>HQB.AX</b>\nno price read');
    expect(everyWord(io)).not.toContain('Australian economy');
  });

  it('counts every earlier read as shown when the deliveries cannot be read', async () => {
    const { tables, io } = setup();
    tables.ipos = [{ symbol: 'QRYL', company_name: 'Quarry Labs', ipo_date: '2026-12-15', exchange: 'NYSE', status: 'priced', offer_price: '18' }];
    io.now = () => morning;
    expect(await sendEdition(io)).toBe('sent');
    const from = io.client.from;
    io.client.from = (table: string) => {
      const query = from(table);
      // Reading which reads were delivered fails; writing the next delivery still works.
      if (table === 'notification_deliveries') query.in = () => { throw new Error('unreadable'); };
      return query;
    };
    expect(everyWord(io)).toContain('Quarry Labs');
    io.send.mockClear();
    io.now = () => morning + 24 * 3600_000;
    expect(await sendEdition(io)).toBe('sent');
    expect(everyWord(io)).not.toContain('Quarry Labs');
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

// The hourly watch pages when a read slot has no claim, but only where a read was owed. Its test for
// "owed" (reads_wanted in workers/stock_scanner/delivery_watch.py) must be this file's sender's own.
// The same made-up readers go through both: here, and in tests/test_delivery_watch.py.
describe('a read is owed: one rule for the app and for the watch', () => {
  it.each(owed.cases)('$name', async (shared) => {
    const { tables, io } = setup();
    tables.user_alert_preferences = shared.readers.map((patch, i) => ({ ...owed.base, ...patch, user_id: i === 0 ? 'only' : 'ordinary' }));
    io.now = () => Date.parse(owed.slots[shared.slot as keyof typeof owed.slots]);
    // The app refuses two readers by throwing: nobody is sent a read, which is "not owed" to the watch.
    const outcome = await sendEdition(io).catch(() => 'refused');
    expect(outcome).toBe(shared.owed ? 'sent' : shared.readers.length > 1 ? 'refused' : 'paused');
    expect(io.send).toHaveBeenCalledTimes(!shared.owed ? 0 : shared.slot === 'morning' ? 2 : 1);
  });
});
