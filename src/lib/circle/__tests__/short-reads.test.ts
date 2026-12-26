import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';
import type { SendTelegramOptions } from '@/lib/notifications/telegram';
import { visibleText } from '@/lib/notifications/telegram-templates';
import type { DeliveryRecord } from '@/lib/notifications/types';
import { buildWorldSnapshot, type DailyBars, type InstrumentMove } from '@/lib/world/compute';
import { ANNOUNCEMENT, sendAccountReads, type AccountReadsIo } from '../account-reads';
import { sendCircleRead, type BroadcastIo } from '../broadcast';
import { READ_CHARS, visibleLength } from '../daily-read';
import { handleCircleMessage, type CircleIo } from '../handle';
import type { NoteWriter } from '../reads';
import { EVERYONE, NEW_LOOK, shortReadsIo, shortReadsOn, type ShortReadsIo } from '../short-reads';
import { CircleStore, type CircleMember } from '../store';
import { fakeRedis } from './fake-redis';

// Absolute instants only. Sydney is eleven hours ahead of UTC in December.
const TUE_MORNING = Date.parse('2026-12-21T21:45:00Z'); // Tue 22 Dec, 8:45am
const TUE_NINE = Date.parse('2026-12-21T22:07:00Z'); // Tue 22 Dec, 9:07am
const TUE_EVENING = Date.parse('2026-12-22T08:15:00Z'); // Tue 22 Dec, 7:15pm
const WED_MORNING = Date.parse('2026-12-22T21:45:00Z'); // Wed 23 Dec, 8:45am
const SAT_MORNING = Date.parse('2026-12-25T21:45:00Z'); // Sat 26 Dec, 8:45am
const MON_EVENING = Date.parse('2026-12-28T08:15:00Z'); // Mon 28 Dec, 7:15pm
const APP = 'https://lyra.example.test';
const OLDER_NOTE = 'Markets in Asia closed lower on the day.';
const NOTE = visibleText(NEW_LOOK);

/** Seventy weekday bars, the last one on `last`. 05:00 UTC is the same calendar day in every market's own zone. */
function barsTo(last: string, timezone: string, tail: number[]): DailyBars {
  const times: number[] = [];
  for (let t = Date.parse(`${last}T05:00:00Z`); times.length < 70; t -= 86_400_000) if (![0, 6].includes(new Date(t).getUTCDay())) times.unshift(t / 1000);
  return { closes: [...Array.from({ length: 70 - tail.length }, () => 100), ...tail], times, timezone, period: null };
}

const MARKETS: Array<[symbol: string, timezone: string, here: boolean]> = [
  ['^N225', 'Asia/Tokyo', true],
  ['^KS11', 'Asia/Seoul', true],
  ['^HSI', 'Asia/Hong_Kong', true],
  ['000001.SS', 'Asia/Shanghai', true],
  ['^TWII', 'Asia/Taipei', true],
  ['^AXJO', 'Australia/Sydney', true],
  ['^AXIJ', 'Australia/Sydney', true],
  ['^STOXX', 'Europe/Zurich', false],
  ['^GDAXI', 'Europe/Berlin', false],
  ['^FTSE', 'Europe/London', false],
  ['^FCHI', 'Europe/Paris', false],
  ['^GSPC', 'America/New_York', false],
  ['^NDX', 'America/New_York', false],
  ['^DJI', 'America/New_York', false],
  ['^RUT', 'America/New_York', false],
  ['^SOX', 'America/New_York', false],
  ['NVDA', 'America/New_York', false],
  ['AMD', 'America/New_York', false],
];

/** A board read at `ms`. Europe and America last traded on `west`; Asia and Australia on `east` (a day later by the evening). */
function board(ms: number, west: string, east = west) {
  return buildWorldSnapshot(new Map(MARKETS.map(([symbol, timezone, here], i) => [symbol, barsTo(here ? east : west, timezone, [100, 100.4, 100.9, 100.6, 101.2, 101.2 + (i % 5) * 0.3])])), ms);
}

const story = (title: string, path: string, published_at: string): Row => ({ title, source: 'Example Wire', url: `https://news.example.test/${path}`, published_at, created_at: published_at });
/** The news worker's tags for the stories, each naming one of the companies the messages take news about. */
const tags = (stories: Row[]): Row[] => stories.map(({ title, source, published_at }) => ({ ticker: 'NVDA', headline: title, source, published_at }));
const bar = (symbol: string, candle_time: string, close: number): Row => ({ symbol, candle_time, timeframe: '1h', signal_status: 'no_setup', signal_score: 40, raw_payload: { close } });

/** What the app's database holds: the names, Monday's and Friday's closes, and the stories given. */
function market(stories: Row[] = []): Record<string, Row[]> {
  return {
    news_items: stories,
    ticker_news_map: tags(stories),
    stock_tickers: [
      { symbol: 'KSTL', company_name: 'Kestrel Micro', industry: null, is_active: true },
      { symbol: 'NVRB', company_name: 'Norvale Robotics', industry: null, is_active: true },
    ],
    stock_signals: [bar('KSTL', '2026-12-21T20:30:00Z', 52.4), bar('NVRB', '2026-12-21T20:30:00Z', 41.9), bar('KSTL', '2026-12-18T20:30:00Z', 49.2), bar('NVRB', '2026-12-18T20:30:00Z', 42.3)],
    notification_events: [],
    notification_deliveries: [],
  };
}

interface Sent {
  chatId: string;
  text: string;
  options?: SendTelegramOptions;
}
const buttons = (message: Sent) => ((message.options?.replyMarkup as { inline_keyboard: Array<Array<{ text: string; url?: string }>> } | undefined)?.inline_keyboard ?? []).flat();
const labels = (message: Sent) => buttons(message).map((button) => button.text);
const isShort = (message: Sent) => message.text.includes('<pre>') && message.text.includes('Times in Sydney');
const words = (message: Sent) => visibleText(message.text);
const writer: NoteWriter = { ready: () => true, write: async () => ({ text: OLDER_NOTE, model: 'groq:test' }) };
const holdings = async (symbols: string[]) => symbols.map((symbol) => ({ symbol, label: symbol, change1d: 6.5, change5d: 3, unit: 'percent' }) as InstrumentMove);

function member(overrides: Partial<CircleMember> = {}): CircleMember {
  return { chatId: '1001', name: 'Sam', role: 'member', joinedAt: '2026-11-17T00:00:00.000Z', topics: [], holdings: ['KSTL'], reads: { morning: true, evening: true }, paused: false, ...overrides };
}

/** The friends circle, with the short reads handed in exactly as the route hands them in. */
function circle(data: Record<string, Row[]> = market()) {
  const { redis } = fakeRedis();
  const store = new CircleStore(redis);
  const sent: Sent[] = [];
  const send: BroadcastIo['send'] = async (chatId, text, _key, options) => {
    sent.push({ chatId, text, options });
    return { status: 'sent' } as DeliveryRecord;
  };
  const client = fakeSupabase(data) as unknown as AccountReadsIo['client'];
  const io = (ms: number, west: string, east = west, extra: Partial<BroadcastIo> = {}): BroadcastIo => ({
    store,
    send,
    snapshot: async () => board(ms, west, east),
    headlines: async () => [],
    ipos: async () => [],
    holdings,
    writer,
    circleOn: true,
    groupChatId: null,
    updatesUrl: `${APP}/updates`,
    short: shortReadsIo({ client, app: APP, filings: async () => [] }),
    ...extra,
  });
  return { store, sent, io, data, redis, client };
}

beforeEach(() => vi.stubEnv('SHORT_READS_ENABLED', '1'));
afterEach(() => vi.unstubAllEnvs());

describe('the switch', () => {
  it('is off unless it is exactly 1, and then hands the senders nothing', () => {
    const deps = { client: null, app: APP, filings: async () => [] };
    for (const value of ['', '0', 'true', 'yes']) {
      vi.stubEnv('SHORT_READS_ENABLED', value);
      expect(shortReadsOn()).toBe(false);
      expect(shortReadsIo(deps)).toBeUndefined();
    }
    vi.stubEnv('SHORT_READS_ENABLED', ' 1 ');
    expect(shortReadsIo(deps)).toBeDefined();
  });

  it('switched off, a friend gets the read they get today and nothing is kept', async () => {
    vi.stubEnv('SHORT_READS_ENABLED', '');
    const off = circle();
    await off.store.saveMember(member());
    const result = await sendCircleRead('morning', TUE_MORNING, off.io(TUE_MORNING, '2026-12-21'));
    expect(result).toMatchObject({ status: 'sent', delivered: 1, short: 0 });
    expect(isShort(off.sent[0]!)).toBe(false);
    expect(off.sent[0]!.text).toContain(OLDER_NOTE);
    expect(labels(off.sent[0]!)).toEqual(['👍 Useful', 'Why?', 'Mute a name', 'Less like this', 'Open in Lyra']);
    expect(await off.store.shortRead('1001')).toBeNull();
    expect(await off.store.shortRead(EVERYONE)).toBeNull();
  });
});

describe('the friends read, switched on', () => {
  it('sends each member the short read with their own names, once, to the same people as before', async () => {
    const h = circle(market([story('Chip equipment makers win relief from new export rules', 'chips', '2026-12-21T12:00:00Z')]));
    await h.store.saveMember(member());
    await h.store.saveMember(member({ chatId: '1002', name: 'Alex', paused: true }));
    await h.store.saveMember(member({ chatId: '1003', name: 'Jo', reads: { morning: false, evening: true } }));
    const first = await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21'));
    expect(first).toMatchObject({ status: 'sent', recipients: 1, delivered: 1, failed: 0, short: 1, readId: 'm20261222' });
    expect(h.sent.map((message) => message.chatId)).toEqual(['1001']);
    const read = h.sent[0]!;
    expect(isShort(read)).toBe(true);
    expect(read.text).not.toContain(OLDER_NOTE);
    const said = words(read).replace(`${NOTE}\n\n`, '');
    expect(said.split('\n')[0]).toBe('Lyra morning read · Tue, 22 Dec');
    expect(said).toContain('World pulse, Mon, 21 Dec');
    expect(said).toContain('New today\n• Chip equipment makers win relief from new export rules (Example Wire)');
    expect(said).toContain('Your names\n1 up and 0 down on Monday\n• Kestrel Micro +6.5% on Monday: no news found');
    expect(said.length).toBeLessThanOrEqual(READ_CHARS.morning);
    // The buttons a read has always had, and the page behind it.
    expect(labels(read)).toEqual(['👍 Useful', 'Why?', 'Mute a name', 'Less like this', 'Full read']);
    expect(buttons(read).at(-1)!.url).toBe(`${APP}/updates/read`);
    // The retry firing finds it sent.
    expect((await sendCircleRead('morning', TUE_MORNING + 30 * 60_000, h.io(TUE_MORNING, '2026-12-21'))).status).toBe('already_sent');
    expect(h.sent).toHaveLength(1);
  });

  it('says once that the look is new, and never to someone who joined today', async () => {
    const h = circle();
    await h.store.saveMember(member());
    await h.store.saveMember(member({ chatId: '1004', name: 'Kit', joinedAt: '2026-12-21T20:00:00.000Z' }));
    await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21'));
    const [sam, kit] = h.sent;
    expect(words(sam!).split('\n')[0]).toBe('New look: shorter, with the world pulse first and the rest behind Full read.');
    expect(words(kit!).split('\n')[0]).toBe('Lyra morning read · Tue, 22 Dec');
    await sendCircleRead('evening', TUE_EVENING, h.io(TUE_EVENING, '2026-12-21', '2026-12-22'));
    expect(h.sent).toHaveLength(4);
    for (const evening of h.sent.slice(2)) expect(words(evening)).not.toContain('New look');
  });

  it('does not say it again to a member back after the kept message has gone', async () => {
    const h = circle();
    await h.store.saveMember(member());
    await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21'));
    expect(words(h.sent[0]!)).toContain('New look');
    // The kept message lasts eight days. A member away for longer comes back to none.
    await h.redis(['DEL', 'lyra:circle:short:1001']);
    await sendCircleRead('morning', WED_MORNING, h.io(WED_MORNING, '2026-12-22'));
    expect(isShort(h.sent[1]!)).toBe(true);
    expect(words(h.sent[1]!)).not.toContain('New look');
    // Leaving forgets that too.
    await h.store.removeMember('1001');
    expect(await h.store.shortTold()).toEqual(new Set());
  });

  it('says it once in the group as well', async () => {
    const h = circle();
    await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21', '2026-12-21', { groupChatId: '-500' }));
    await sendCircleRead('evening', TUE_EVENING, h.io(TUE_EVENING, '2026-12-21', '2026-12-22', { groupChatId: '-500' }));
    expect(h.sent.map((message) => message.chatId)).toEqual(['-500', '-500']);
    expect(words(h.sent[0]!).split('\n')[0]).toBe('New look: shorter, with the world pulse first and the rest behind Full read.');
    expect(words(h.sent[1]!)).not.toContain('New look');
  });

  it('counts new from the read the member last had: this morning, or yesterday evening for a member on evenings only', async () => {
    const robots = story('Robot makers report record orders from car plants', 'robots', '2026-12-22T03:00:00Z'); // Tue 2:00pm
    const turbines = story('Data centre builders turn to small gas turbines as grid waits grow', 'power', '2026-12-22T20:00:00Z'); // Wed 7:00am
    const h = circle(market([robots, turbines]));
    await h.store.saveMember(member());
    await h.store.saveMember(member({ chatId: '1003', name: 'Jo', holdings: [], reads: { morning: false, evening: true } }));
    await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21'));
    await sendCircleRead('evening', TUE_EVENING, h.io(TUE_EVENING, '2026-12-21', '2026-12-22'));
    const [, sam, jo] = h.sent;
    expect(isShort(sam!)).toBe(true);
    expect(words(sam!)).toContain('New since this morning\n• Robot makers report record orders from car plants (Example Wire)');
    expect(visibleLength(sam!.text)).toBeLessThanOrEqual(READ_CHARS.evening);
    // Jo has had no read before this one, so there is no read of Jo's to count from.
    expect(jo!.chatId).toBe('1003');
    expect(words(jo!)).toContain('New since this morning\n• Robot makers report record orders');
    // Wednesday evening: Sam had Wednesday morning's read, which showed the turbines story. Jo last read on Tuesday evening.
    await sendCircleRead('morning', WED_MORNING, h.io(WED_MORNING, '2026-12-22'));
    const WED_EVENING = TUE_EVENING + 86_400_000;
    await sendCircleRead('evening', WED_EVENING, h.io(WED_EVENING, '2026-12-22', '2026-12-23'));
    const wednesday = h.sent.slice(-2);
    expect(wednesday.map((message) => message.chatId)).toEqual(['1001', '1003']);
    expect(words(wednesday[0]!)).toContain('Nothing new since this morning.');
    expect(words(wednesday[1]!)).toContain('New since yesterday evening\n• Data centre builders turn to small gas turbines as grid waits grow (Example Wire)');
    expect(words(wednesday[1]!)).not.toContain('Robot makers');
  });

  it('after a weekend, says "this morning", which is as far back as it looked', async () => {
    const h = circle();
    await h.store.saveMember(member());
    await sendCircleRead('morning', SAT_MORNING, h.io(SAT_MORNING, '2026-12-24'));
    // No read goes out on a Monday morning, so the read before Monday evening's was Saturday's, 58 hours back.
    await sendCircleRead('evening', MON_EVENING, h.io(MON_EVENING, '2026-12-24', '2026-12-28'));
    expect(words(h.sent[1]!)).toContain('Nothing new since this morning.');
    expect(words(h.sent[1]!)).not.toMatch(/Saturday|your last read|since midday/);
  });

  it('does not show a member again what an earlier read of theirs showed', async () => {
    const h = circle(market([story('Robot makers report record orders from car plants', 'robots', '2026-12-22T03:00:00Z')]));
    await h.store.saveMember(member());
    // Jo takes the morning read only, so Tuesday evening's story is still new to Jo on Wednesday.
    await h.store.saveMember(member({ chatId: '1003', name: 'Jo', holdings: [], reads: { morning: true, evening: false } }));
    await sendCircleRead('evening', TUE_EVENING, h.io(TUE_EVENING, '2026-12-21', '2026-12-22'));
    expect(h.sent.map((message) => message.chatId)).toEqual(['1001']);
    expect(words(h.sent[0]!)).toContain('Robot makers report record orders');
    await sendCircleRead('morning', WED_MORNING, h.io(WED_MORNING, '2026-12-22'));
    const [sam, jo] = h.sent.slice(1);
    expect(sam!.chatId).toBe('1001');
    expect(words(sam!)).not.toContain('Robot makers report record orders');
    expect(words(jo!)).toContain('New today\n• Robot makers report record orders from car plants (Example Wire)');
  });

  it('leaves out the chat that already has today’s Sydney read, so nobody gets a morning twice', async () => {
    const sydney = (status: string): Record<string, Row[]> => ({
      ...market(),
      user_alert_preferences: [{ user_id: 'u9', frequency: 'briefings_only', timezone: 'Australia/Sydney', telegram_enabled: true, alert_mode: 'all', mute_all: false, muted_until: null, quiet_hours_enabled: false, quiet_start: '22:00', quiet_end: '07:00' }],
      notification_channels: [{ user_id: 'u9', channel_type: 'telegram', destination: '9000', is_verified: true, is_active: true }],
      telegram_chat_proofs: [{ chat_id: '9000', user_id: 'u9' }],
      notification_events: [{ id: 'e1', user_id: 'u9', type: 'market_read', dedupe_key: 'sydney-read/2026-12-22/morning' }],
      notification_deliveries: [{ event_id: 'e1', user_id: 'u9', channel: 'telegram', status }],
    });
    const h = circle(sydney('sent'));
    await h.store.saveMember(member());
    await h.store.saveMember(member({ chatId: '9000', name: 'Owner', role: 'owner' }));
    const result = await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21'));
    expect(h.sent.map((message) => message.chatId)).toEqual(['1001']);
    expect(result).toMatchObject({ delivered: 1, skipped: 1 });
    // The evening is its own read: the morning's delivery says nothing about it. That chat knows the look from its Sydney reads.
    await sendCircleRead('evening', TUE_EVENING, h.io(TUE_EVENING, '2026-12-21', '2026-12-22'));
    expect(h.sent.slice(1).map((message) => message.chatId).sort()).toEqual(['1001', '9000']);
    expect(words(h.sent.find((message, index) => index > 0 && message.chatId === '9000')!)).not.toContain('New look');
    // A Sydney read that failed to send reached nobody, so the friends read still goes to that chat.
    const failed = circle(sydney('failed'));
    await failed.store.saveMember(member({ chatId: '9000', name: 'Owner', role: 'owner' }));
    await sendCircleRead('morning', TUE_MORNING, failed.io(TUE_MORNING, '2026-12-21'));
    expect(failed.sent.map((message) => message.chatId)).toEqual(['9000']);
  });

  it('still sends that chat what follows a read, such as the one-time check-in', async () => {
    vi.stubEnv('CHECK_IN_ENABLED', '1');
    const everyone: ShortReadsIo = { prepare: async () => ({ fullReadUrl: `${APP}/updates/read`, for: () => null }), gone: async () => '9000' };
    const h = circle();
    await h.store.saveMember(member({ chatId: '9000', name: 'Owner', role: 'owner', joinedAt: '2026-11-01T00:00:00.000Z' }));
    const result = await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21', '2026-12-21', { short: everyone }));
    expect(result).toMatchObject({ delivered: 0, skipped: 1 });
    // No read, and the check-in a read brings after the first week.
    expect(h.sent).toHaveLength(1);
    expect(h.sent[0]!.chatId).toBe('9000');
    expect(isShort(h.sent[0]!)).toBe(false);
    expect(h.sent[0]!.text).not.toContain('morning read');
    expect((await h.store.getMember('9000'))!.checkIn).toBeDefined();
  });

  it('sends the older read when the short one cannot be made, so nobody misses a read', async () => {
    const unread: ShortReadsIo = { prepare: async () => null, gone: async () => null };
    const one = circle();
    await one.store.saveMember(member());
    const result = await sendCircleRead('morning', TUE_MORNING, one.io(TUE_MORNING, '2026-12-21', '2026-12-21', { short: unread }));
    expect(result).toMatchObject({ delivered: 1, short: 0 });
    expect(one.sent[0]!.text).toContain(OLDER_NOTE);
    expect(labels(one.sent[0]!)).toContain('Open in Lyra');
    // The shared part was read, and this one member's message still could not be made.
    const none: ShortReadsIo = { prepare: async () => ({ fullReadUrl: `${APP}/updates/read`, for: () => null }), gone: async () => null };
    const two = circle();
    await two.store.saveMember(member());
    await sendCircleRead('morning', TUE_MORNING, two.io(TUE_MORNING, '2026-12-21', '2026-12-21', { short: none }));
    expect(two.sent[0]!.text).toContain(OLDER_NOTE);
    expect(await two.store.shortRead('1001')).toBeNull();
    // A reader that throws is a failed read like any other.
    const broken: ShortReadsIo = { prepare: async () => Promise.reject(new Error('unreadable')), gone: async () => null };
    const three = circle();
    await three.store.saveMember(member());
    expect((await sendCircleRead('morning', TUE_MORNING, three.io(TUE_MORNING, '2026-12-21', '2026-12-21', { short: broken }))).delivered).toBe(1);
  });

  it('keeps the shares under US$5 for a member who ticked them', async () => {
    const h = circle();
    await h.store.saveMember(member({ capTiers: ['penny'] }));
    await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21', '2026-12-21', { scannedPrices: async () => [{ symbol: 'PNNY', price: 2.4, day: '2026-12-21' }] }));
    expect(isShort(h.sent[0]!)).toBe(true);
    expect(words(h.sent[0]!)).toContain('Shares under US$5');
    expect(words(h.sent[0]!)).toContain('PNNY');
  });

  it('gives the group the copy with nobody’s names in it, and no buttons', async () => {
    const h = circle();
    await h.store.saveMember(member());
    const result = await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21', '2026-12-21', { groupChatId: '-500' }));
    expect(result).toMatchObject({ recipients: 2, delivered: 2, short: 2 });
    const group = h.sent.find((message) => message.chatId === '-500')!;
    expect(isShort(group)).toBe(true);
    expect(words(group)).not.toMatch(/Your names|Kestrel/);
    expect(buttons(group)).toEqual([]);
  });

  it('shows the owners a rehearsal of the short read and leaves no trace of it', async () => {
    const h = circle();
    await h.store.saveMember(member());
    await h.store.saveMember(member({ chatId: '9000', name: 'Owner', role: 'owner' }));
    const result = await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21'), { rehearsal: true });
    expect(result).toMatchObject({ status: 'sent', rehearsal: true, delivered: 1, short: 1 });
    expect(h.sent.map((message) => message.chatId)).toEqual(['9000']);
    expect(isShort(h.sent[0]!)).toBe(true);
    expect(words(h.sent[0]!).split('\n')[0]).toBe('🧪 Rehearsal - only owners see this.');
    // It shows the line a member's first short read will carry, and uses it up for nobody.
    expect(words(h.sent[0]!)).toContain('New look');
    expect(await h.store.shortRead('9000')).toBeNull();
    expect(await h.store.shortRead(EVERYONE)).toBeNull();
    expect(await h.store.shortTold()).toEqual(new Set());
    // The real read that follows is untouched by it.
    expect((await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21'))).delivered).toBe(2);
  });

  it('lets the owners rehearse the short read while it is still switched off for everyone else', async () => {
    vi.stubEnv('SHORT_READS_ENABLED', '');
    const h = circle();
    await h.store.saveMember(member());
    await h.store.saveMember(member({ chatId: '9000', name: 'Owner', role: 'owner' }));
    const preview = shortReadsIo({ client: h.client, app: APP, filings: async () => [] }, true);
    const rehearsal = await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21', '2026-12-21', { short: preview }), { rehearsal: true });
    expect(rehearsal).toMatchObject({ rehearsal: true, delivered: 1, short: 1 });
    expect(h.sent.map((message) => message.chatId)).toEqual(['9000']);
    expect(isShort(h.sent[0]!)).toBe(true);
    // The read everyone gets that morning is still today's read.
    const real = await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21'));
    expect(real).toMatchObject({ delivered: 2, short: 0 });
    for (const message of h.sent.slice(1)) expect(isShort(message)).toBe(false);
  });

  it('shows the read again on /read exactly as it was sent, and forgets it when the member leaves', async () => {
    const h = circle();
    await h.store.saveMember(member());
    await sendCircleRead('morning', TUE_MORNING, h.io(TUE_MORNING, '2026-12-21'));
    const again: Sent[] = [];
    const pending: Array<() => Promise<void>> = [];
    const io = {
      store: h.store,
      send: async (chatId: string, text: string, _key: string, options?: SendTelegramOptions) => {
        again.push({ chatId, text, options });
        return { status: 'sent' } as DeliveryRecord;
      },
      answerTap: async () => ({ ok: true }),
      editMarkup: async () => ({ ok: true }),
      typing: async () => ({ ok: true }),
      later: (work: () => Promise<void>) => {
        pending.push(work);
      },
      appUrl: `${APP}/updates`,
      config: { inviteCode: 'invite-code-123456', ownerCode: 'owner-code-1234567', maxMembers: 4, botUsername: 'lyra_test_bot', groupChatId: null },
      snapshot: async () => board(TUE_MORNING, '2026-12-21'),
      now: () => new Date(TUE_MORNING + 3_600_000),
    } as unknown as CircleIo;
    await handleCircleMessage({ updateId: 7, chatId: '1001', chatType: 'private', fromId: '1001', firstName: 'Sam', text: '/read', replyTo: null, repliesToBot: false }, io);
    while (pending.length) await pending.shift()!();
    // Without its date line and the one-time note: the message itself, with the member's own names.
    expect(again).toHaveLength(1);
    expect(h.sent[0]!.text.endsWith(again[0]!.text)).toBe(true);
    expect(words(again[0]!)).toContain('Your names\n1 up and 0 down on Monday\n• Kestrel Micro +6.5% on Monday: no news found');
    expect(labels(again[0]!)).toEqual(['👍 Useful', 'Why?', 'Mute a name', 'Less like this', 'Full read']);
    expect(buttons(again[0]!).at(-1)!.url).toBe(`${APP}/updates/read`);
    // "Why?" does not promise this member's markets first: the short read has one order for everyone.
    await h.store.saveMember({ ...(await h.store.getMember('1001'))!, topics: ['asia'] });
    await handleCircleMessage({ updateId: 9, chatId: '1001', chatType: 'private', fromId: '1001', firstName: 'Sam', text: '/why', replyTo: null, repliesToBot: false }, io);
    while (pending.length) await pending.shift()!();
    expect(again.at(-1)!.text).toContain('the markets in the same order for everyone');
    expect(again.at(-1)!.text).not.toMatch(/come first|\/topics/);
    again.pop();
    // Their names are in that message, so it goes when they go.
    await h.store.removeMember('1001');
    expect(await h.store.shortRead('1001')).toBeNull();
    // Someone with no read of their own (they joined after it went) is shown the copy with nobody's names in it, and is not told later that the look is new.
    await h.store.saveMember(member({ chatId: '1005', name: 'Rae', joinedAt: '2026-12-10T00:00:00.000Z' }));
    await handleCircleMessage({ updateId: 8, chatId: '1005', chatType: 'private', fromId: '1005', firstName: 'Rae', text: '/read', replyTo: null, repliesToBot: false }, io);
    while (pending.length) await pending.shift()!();
    expect(again).toHaveLength(2);
    expect(isShort(again[1]!)).toBe(true);
    expect(words(again[1]!)).not.toMatch(/Your names|Kestrel/);
    await sendCircleRead('evening', TUE_EVENING, h.io(TUE_EVENING, '2026-12-21', '2026-12-22'));
    expect(h.sent.at(-1)!.chatId).toBe('1005');
    expect(words(h.sent.at(-1)!)).not.toContain('New look');
  });
});

// --- connected accounts ---------------------------------------------------------------------------

const TOLD = { marketReads: { on: true, toldAt: '2026-12-01T00:00:00Z' } };

/** One connected, proven account per id, on the default times (9:00am Tuesday to Saturday, 9:00pm Monday to Friday, Sydney). */
function accounts(people: Array<{ id: string; pref?: Row; profile?: Row | null }>, more: Record<string, Row[]> = {}): Record<string, Row[]> {
  return {
    ...market(),
    notification_channels: people.map(({ id }) => ({ user_id: id, channel_type: 'telegram', destination: `10${id}`, is_active: true, is_verified: true })),
    telegram_chat_proofs: people.map(({ id }) => ({ chat_id: `10${id}`, user_id: id })),
    user_alert_preferences: people.map(({ id, pref }) => ({ user_id: id, ...pref })),
    preference_profiles: people.filter((person) => person.profile !== null).map(({ id, profile }) => ({ user_id: id, profile: profile ?? TOLD })),
    portfolio_positions: people.map(({ id }) => ({ user_id: id, symbol: 'KSTL', is_active: true })),
    watchlist_items: people.map(({ id }) => ({ user_id: id, symbol: 'NVRB', is_active: true })),
    ...more,
  };
}

function account(data: Record<string, Row[]>) {
  const sent: Sent[] = [];
  const client = fakeSupabase(data) as unknown as AccountReadsIo['client'];
  const store = new CircleStore(fakeRedis().redis);
  const io = (ms: number, west: string, east = west): AccountReadsIo => ({
    client,
    store,
    send: async (chatId, text, _key, options) => {
      sent.push({ chatId, text, options });
      return { status: 'sent' } as DeliveryRecord;
    },
    snapshot: async () => board(ms, west, east),
    headlines: async () => [],
    ipos: async () => [],
    holdings,
    writer,
    updatesUrl: `${APP}/updates`,
    appUrl: APP,
    short: shortReadsIo({ client, app: APP, filings: async () => [] }),
  });
  return { sent, io, store, data };
}

describe('the read for connected accounts, switched on', () => {
  beforeEach(() => vi.stubEnv('ACCOUNT_READS_ENABLED', '1'));

  it('sends the short read at the person’s own time, with their names, the stop button and a history record', async () => {
    const stories = [story('Chip equipment makers win relief from new export rules', 'chips', '2026-12-21T12:00:00Z')];
    const h = account(accounts([{ id: '1' }], { news_items: stories, ticker_news_map: tags(stories) }));
    const result = await sendAccountReads(TUE_NINE, h.io(TUE_NINE, '2026-12-21'));
    expect(result).toMatchObject({ status: 'sent', delivered: 1, short: 1, ownNotes: 0 });
    const read = h.sent[0]!;
    expect(read.chatId).toBe('101');
    expect(isShort(read)).toBe(true);
    expect(words(read).split('\n')[0]).toBe('Lyra morning read · Tue, 22 Dec');
    expect(words(read)).toContain('Your names\n1 up and 0 down on Monday\n• Kestrel Micro +6.5% on Monday: no news found');
    expect(visibleLength(read.text)).toBeLessThanOrEqual(READ_CHARS.morning);
    expect(labels(read)).toEqual(['Why?', 'Mute a name', 'Less like this', 'Full read', 'Stop these reads']);
    expect(h.data.notification_events).toMatchObject([{ user_id: '1', type: 'market_read', title: 'Morning read', url: `${APP}/updates/read` }]);
    expect((h.data.notification_events![0]!.payload as { editionKeys: string[] }).editionKeys.length).toBeGreaterThan(0);
    // Once per person, slot and date.
    expect((await sendAccountReads(TUE_NINE + 30 * 60_000, h.io(TUE_NINE, '2026-12-21'))).delivered).toBe(0);
    expect(h.sent).toHaveLength(1);
  });

  it('still sends nothing to a person who muted, snoozed or turned the reads off, or in their quiet hours', async () => {
    const h = account(
      accounts([
        { id: '1', pref: { mute_all: true } },
        { id: '2', pref: { muted_until: '2026-12-30T00:00:00Z' } },
        { id: '3', profile: { marketReads: { on: false, toldAt: '2026-12-01T00:00:00Z' } } },
        { id: '4', pref: { telegram_enabled: false } },
        { id: '5', pref: { quiet_hours_enabled: true, quiet_start: '08:00', quiet_end: '10:00' } },
      ]),
    );
    expect((await sendAccountReads(TUE_NINE, h.io(TUE_NINE, '2026-12-21'))).status).toBe('nobody_due');
    expect(h.sent).toHaveLength(0);
  });

  it('stays off for accounts while their own switch is off, whatever this one says', async () => {
    vi.stubEnv('ACCOUNT_READS_ENABLED', '');
    const h = account(accounts([{ id: '1' }]));
    expect((await sendAccountReads(TUE_NINE, h.io(TUE_NINE, '2026-12-21'))).status).toBe('off');
    expect(h.sent).toHaveLength(0);
  });

  it('tells a person the reads exist before their first one, in the words it has always used', async () => {
    const h = account(accounts([{ id: '1', profile: null }]));
    const result = await sendAccountReads(TUE_NINE, h.io(TUE_NINE, '2026-12-21'));
    expect(result).toMatchObject({ announced: 1, delivered: 0 });
    expect(h.sent.map((message) => message.text)).toEqual([ANNOUNCEMENT]);
  });

  it('leaves a person in the friends circle to the friends read, so nobody gets two', async () => {
    const h = account(accounts([{ id: '1' }]));
    await h.store.saveMember(member({ chatId: '101' }));
    expect((await sendAccountReads(TUE_NINE, h.io(TUE_NINE, '2026-12-21'))).status).toBe('nobody_due');
    expect(h.sent).toHaveLength(0);
  });

  it('says once that the look is new to a person whose earlier reads were the older ones, and counts new from their last read', async () => {
    const older = { id: 'old-1', user_id: '1', type: 'market_read', dedupe_key: 'market_read:evening:2026-12-21:1', payload: {}, created_at: '2026-12-21T10:00:00Z' };
    const stories = [story('Robot makers report record orders from car plants', 'robots', '2026-12-22T03:00:00Z')];
    const h = account(
      accounts([{ id: '1' }], {
        news_items: stories,
        ticker_news_map: tags(stories),
        notification_events: [older],
        notification_deliveries: [{ event_id: 'old-1', user_id: '1', channel: 'telegram', status: 'sent' }],
      }),
    );
    await sendAccountReads(TUE_NINE, h.io(TUE_NINE, '2026-12-21'));
    expect(words(h.sent[0]!).split('\n')[0]).toBe('New look: shorter, with the world pulse first and the rest behind Full read.');
    // 9:07pm the same day: the evening follows this morning's read, and says so.
    const NINE_PM = Date.parse('2026-12-22T10:07:00Z');
    await sendAccountReads(NINE_PM, h.io(NINE_PM, '2026-12-21', '2026-12-22'));
    const evening = h.sent[1]!;
    expect(isShort(evening)).toBe(true);
    expect(words(evening)).not.toContain('New look');
    expect(words(evening)).toContain('New since this morning\n• Robot makers report record orders from car plants (Example Wire)');
  });

  it('sends the older read to a person whose short read cannot be made', async () => {
    const h = account(accounts([{ id: '1' }]));
    const unread: ShortReadsIo = { prepare: async () => null, gone: async () => null };
    const result = await sendAccountReads(TUE_NINE, { ...h.io(TUE_NINE, '2026-12-21'), short: unread });
    expect(result).toMatchObject({ delivered: 1, short: 0 });
    expect(isShort(h.sent[0]!)).toBe(false);
    expect(labels(h.sent[0]!)).toEqual(['Why?', 'Mute a name', 'Less like this', 'Open in Lyra', 'Stop these reads']);
  });
});
