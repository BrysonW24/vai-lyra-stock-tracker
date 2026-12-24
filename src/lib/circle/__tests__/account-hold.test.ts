import { describe, expect, it } from 'vitest';
import { buildWorldSnapshot, type DailyBars, type InstrumentMove } from '@/lib/world/compute';
import type { DeliveryRecord } from '@/lib/notifications/types';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { accountHold, holdWithMemory, type AccountHold } from '../account-hold';
import { sendCircleRead, type BroadcastIo } from '../broadcast';
import type { NoteWriter } from '../reads';
import { CircleStore, type CircleMember } from '../store';
import { fakeRedis } from './fake-redis';

// Absolute instants only. 09:00 in Sydney (AEDT) on Wed 18 Nov 2026; the retry firing is 09:30.
const NOW_MS = Date.parse('2026-11-17T22:00:00Z');
const RETRY_MS = NOW_MS + 30 * 60_000;

type Row = Record<string, unknown>;

/**
 * A database answering the filters the hold check uses. `broken` names a table that errors, with `code`.
 * A linked chat is a confirmed one unless `telegram_chat_proofs` is given: pairing writes both rows.
 */
function database(tables: { telegram_chat_proofs?: Row[]; notification_channels?: Row[]; user_alert_preferences?: Row[]; preference_profiles?: Row[] }, broken?: string, code = '500'): SupabaseLike {
  const proofs = (tables.notification_channels ?? []).map((row) => ({ chat_id: row.destination, user_id: row.user_id }));
  return {
    from: (table: string) => {
      let found: Row[] = ({ telegram_chat_proofs: proofs, ...tables } as Record<string, Row[] | undefined>)[table] ?? [];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => ((found = found.filter((row) => row[column] === value)), query),
        limit: (count: number) => ((found = found.slice(0, count)), query),
        then: (resolve: (value: { data: Row[] | null; error: unknown }) => unknown) => resolve(table === broken ? { data: null, error: { code } } : { data: found, error: null }),
      };
      return query;
    },
  };
}

const link = (chat: string, user = 'u1', extra: Row = {}): Row => ({ user_id: user, channel_type: 'telegram', destination: chat, is_active: true, ...extra });
const pref = (extra: Row = {}, user = 'u1'): Row => ({ user_id: user, telegram_enabled: true, mute_all: false, alert_mode: 'normal', muted_until: null, quiet_hours_enabled: true, quiet_start: '22:00:00', quiet_end: '07:00:00', timezone: 'Australia/Sydney', ...extra });
const hold = (tables: Parameters<typeof database>[0], broken?: string, at = NOW_MS) => accountHold(database(tables, broken), '1001', at);

describe('whether a linked account holds a friends read back', () => {
  it('lets the friends list decide for a chat no account is linked to', async () => {
    expect(await hold({})).toBeNull();
    expect(await hold({ notification_channels: [link('2002')], user_alert_preferences: [pref({ mute_all: true })] })).toBeNull();
  });

  it('lets a linked account that has not stopped have its read', async () => {
    expect(await hold({ notification_channels: [link('1001')], user_alert_preferences: [pref()] })).toBeNull();
    // An account with no settings row yet has stopped nothing.
    expect(await hold({ notification_channels: [link('1001')] })).toBeNull();
  });

  it.each([
    ['everything muted', { mute_all: true }],
    ['alerts muted', { alert_mode: 'muted' }],
    ['a timed mute still running', { muted_until: '2026-11-18T03:00:00Z' }],
  ])('holds the read when the account has %s', async (_name, change) => {
    expect(await hold({ notification_channels: [link('1001')], user_alert_preferences: [pref(change)] })).toBe('stopped');
  });

  it('does not read the stored Telegram flag: with an active link, false is the default and not a stop', async () => {
    expect(await hold({ notification_channels: [link('1001')], user_alert_preferences: [pref({ telegram_enabled: false })] })).toBeNull();
  });

  it('holds the read when the account pressed Stop under a read', async () => {
    const tables = { notification_channels: [link('1001')], user_alert_preferences: [pref()], preference_profiles: [{ user_id: 'u1', profile: { marketReads: { on: false } } }] };
    expect(await hold(tables)).toBe('stopped');
  });

  it('lets the read go once a timed mute is over', async () => {
    expect(await hold({ notification_channels: [link('1001')], user_alert_preferences: [pref({ muted_until: '2026-11-17T21:00:00Z' })] })).toBeNull();
  });

  it('holds the read inside the account\'s quiet hours, in the account\'s own time zone', async () => {
    // 09:00 in Sydney is 22:00 the evening before in London.
    const london = { notification_channels: [link('1001')], user_alert_preferences: [pref({ timezone: 'Europe/London' })] };
    expect(await hold(london)).toBe('quiet');
    expect(await hold({ ...london, user_alert_preferences: [pref({ timezone: 'Europe/London', quiet_hours_enabled: false })] })).toBeNull();
    // Sydney quiet hours that run to 09:15 hold the 09:00 firing and not the 09:30 one.
    const late = { notification_channels: [link('1001')], user_alert_preferences: [pref({ quiet_end: '09:15:00' })] };
    expect(await hold(late)).toBe('quiet');
    expect(await hold(late, undefined, RETRY_MS)).toBeNull();
  });

  it('is not let through by a link that is no longer active', async () => {
    // The account disconnected: there is no link to ask through, so the friends list decides.
    expect(await hold({ notification_channels: [link('1001', 'u1', { is_active: false })], user_alert_preferences: [pref({ mute_all: true })] })).toBeNull();
  });

  it('asks only the account that confirmed the chat, whoever else has typed its id', async () => {
    // Anyone signed in can save a link row with any chat id. With no proof it cannot hold somebody else's read.
    const typed = { telegram_chat_proofs: [], notification_channels: [link('1001', 'u2')], user_alert_preferences: [pref({ mute_all: true }, 'u2')] };
    expect(await hold(typed)).toBeNull();
    const both = {
      telegram_chat_proofs: [{ chat_id: '1001', user_id: 'u1' }],
      notification_channels: [link('1001', 'u2'), link('1001', 'u1')],
      user_alert_preferences: [pref({ mute_all: true }, 'u2'), pref({}, 'u1')],
    };
    expect(await hold(both)).toBeNull();
    expect(await hold({ ...both, user_alert_preferences: [pref({}, 'u2'), pref({ mute_all: true }, 'u1')] })).toBe('stopped');
  });

  it('answers unreadable when the proof cannot be read, and nobody when its table is not there', async () => {
    const tables = { notification_channels: [link('1001')], user_alert_preferences: [pref({ mute_all: true })] };
    expect(await accountHold(database(tables, 'telegram_chat_proofs'), '1001', NOW_MS)).toBe('unreadable');
    expect(await accountHold(database(tables, 'telegram_chat_proofs', '42P01'), '1001', NOW_MS)).toBeNull();
  });

  it.each(['notification_channels', 'user_alert_preferences', 'preference_profiles'])('holds the read when %s cannot be read', async (table) => {
    expect(await hold({ notification_channels: [link('1001')], user_alert_preferences: [pref()] }, table)).toBe('unreadable');
  });
});

describe('a database fault and the last known answer', () => {
  const stoppedTables = { notification_channels: [link('1001')], user_alert_preferences: [pref({ mute_all: true })] };

  it('uses the last answer that worked: a chat that had stopped is held, every other chat is sent', async () => {
    const store = new CircleStore(fakeRedis().redis);
    const working = holdWithMemory(database(stoppedTables), store);
    expect(await working('1001', NOW_MS)).toBe('stopped');
    expect(await working('1002', NOW_MS)).toBeNull();
    const faulty = holdWithMemory(database(stoppedTables, 'telegram_chat_proofs'), store);
    expect(await faulty('1001', RETRY_MS)).toBe('stopped');
    expect(await faulty('1002', RETRY_MS)).toBeNull();
    // A friend who joined since the last good lookup is not on the list: sent as before.
    expect(await faulty('1003', RETRY_MS)).toBeNull();
  });

  it('forgets a stop once a later lookup that works says the account started again', async () => {
    const store = new CircleStore(fakeRedis().redis);
    await holdWithMemory(database(stoppedTables), store)('1001', NOW_MS);
    await holdWithMemory(database({ notification_channels: [link('1001')], user_alert_preferences: [pref()] }), store)('1001', NOW_MS);
    expect(await holdWithMemory(database({}, 'telegram_chat_proofs'), store)('1001', RETRY_MS)).toBeNull();
  });

  it('still remembers on Monday morning what it learned on Friday evening', async () => {
    const fake = fakeRedis();
    await holdWithMemory(database(stoppedTables), new CircleStore(fake.redis))('1001', NOW_MS);
    // Friday 20 Nov 7:15pm to Monday 23 Nov 10:15am in Sydney: the last evening firing to the last morning one.
    const weekend = (Date.parse('2026-11-22T23:15:00Z') - Date.parse('2026-11-20T08:15:00Z')) / 1000;
    const lives = fake.commands.filter((command) => String(command[1]).includes('stops') && ['EXPIRE', 'SET'].includes(String(command[0]))).map((command) => Number(command.at(-1)));
    expect(lives).toHaveLength(2);
    for (const seconds of lives) expect(seconds).toBeGreaterThan(weekend);
  });

  it('answers unreadable only when nothing is remembered either', async () => {
    const store = new CircleStore(fakeRedis().redis);
    expect(await holdWithMemory(database({}, 'telegram_chat_proofs'), store)('1001', NOW_MS)).toBe('unreadable');
  });

  it('does not remember quiet hours: in a fault, a chat that was only quiet is sent', async () => {
    const store = new CircleStore(fakeRedis().redis);
    const london = { notification_channels: [link('1001')], user_alert_preferences: [pref({ timezone: 'Europe/London' })] };
    expect(await holdWithMemory(database(london), store)('1001', NOW_MS)).toBe('quiet');
    expect(await holdWithMemory(database(london, 'user_alert_preferences'), store)('1001', RETRY_MS)).toBeNull();
  });

  it('keeps nothing about a friend who has left', async () => {
    const redis = fakeRedis();
    const store = new CircleStore(redis.redis);
    await store.saveMember(friend('1001'));
    await holdWithMemory(database(stoppedTables), store)('1001', NOW_MS);
    await store.removeMember('1001');
    expect(await store.lastKnownStop('1001')).toBe(false);
  });
});

// --- the friends read itself ---------------------------------------------------------------------

function board() {
  const start = Date.parse('2026-07-01T01:00:00Z') / 1000;
  const series: DailyBars = { closes: [...Array.from({ length: 69 }, () => 100), 97], times: Array.from({ length: 70 }, (_, i) => start + i * 86_400), timezone: 'Asia/Tokyo', period: null };
  const map = new Map<string, DailyBars>();
  for (const symbol of ['^N225', '^KS11', '^HSI', '000001.SS', '^TWII', '2330.TW', '005930.KS', '000660.KS', '8035.T', '6857.T', '0700.HK', '^STOXX', '^GDAXI', '^FTSE', 'ASML.AS', 'SAP.DE', '^GSPC', '^NDX', '^SOX', '^AXJO']) map.set(symbol, series);
  return buildWorldSnapshot(map, NOW_MS);
}

const friend = (chatId: string, extra: Partial<CircleMember> = {}): CircleMember => ({
  chatId, name: `Friend ${chatId}`, role: 'member', joinedAt: '2026-11-01T00:00:00Z', topics: [], capTiers: [], holdings: [], reads: { morning: true, evening: true }, paused: false, ...extra,
});

const noWriter: NoteWriter = { ready: () => false, write: async () => null };

function circle() {
  const store = new CircleStore(fakeRedis().redis);
  const sent: string[] = [];
  const moves = board().moves;
  const io = (held: BroadcastIo['held'], extra: Partial<BroadcastIo> = {}): BroadcastIo => ({
    store,
    send: async (chatId) => {
      sent.push(chatId);
      return { status: 'sent' } as DeliveryRecord;
    },
    snapshot: async () => board(),
    headlines: async () => [],
    ipos: async () => [],
    holdings: async (symbols) => symbols.map((symbol): InstrumentMove => ({ ...moves[0]!, symbol, label: symbol })),
    writer: noWriter,
    circleOn: true,
    groupChatId: null,
    updatesUrl: null,
    held,
    ...extra,
  });
  return { store, sent, io };
}

const holds = (by: Record<string, AccountHold | null>): BroadcastIo['held'] => async (chatId) => by[chatId] ?? null;

describe('the friends read and a linked account\'s stop', () => {
  it('sends no copy to a chat whose linked account stopped, and still sends everyone else theirs', async () => {
    const c = circle();
    await c.store.saveMember(friend('1001'));
    await c.store.saveMember(friend('1002'));
    const result = await sendCircleRead('morning', NOW_MS, c.io(holds({ '1001': 'stopped' })));
    expect(c.sent).toEqual(['1002']);
    expect(result).toMatchObject({ status: 'sent', delivered: 1, failed: 0, held: 1 });
    // Nothing is owed to the stopped chat, so the read is done and the next firing stops early.
    expect((await sendCircleRead('morning', RETRY_MS, c.io(holds({ '1001': 'stopped' })))).status).toBe('already_sent');
    expect(c.sent).toEqual(['1002']);
  });

  it('sends the copy at a later firing once the account has started again', async () => {
    const c = circle();
    await c.store.saveMember(friend('1001'));
    await sendCircleRead('morning', NOW_MS, c.io(holds({ '1001': 'quiet' })));
    expect(c.sent).toEqual([]);
    const later = await sendCircleRead('morning', RETRY_MS, c.io(holds({})));
    expect(c.sent).toEqual(['1001']);
    expect(later).toMatchObject({ delivered: 1, held: 0 });
  });

  it('holds a copy back and tries at the next firing when the account cannot be read', async () => {
    const c = circle();
    await c.store.saveMember(friend('1001'));
    const broken: BroadcastIo['held'] = async () => {
      throw new Error('database away');
    };
    expect(await sendCircleRead('morning', NOW_MS, c.io(broken))).toMatchObject({ delivered: 0, held: 1 });
    expect(c.sent).toEqual([]);
    await sendCircleRead('morning', RETRY_MS, c.io(holds({})));
    expect(c.sent).toEqual(['1001']);
  });

  it('counts a copy held with no answer at all, so the run can go red the same hour', async () => {
    const c = circle();
    await c.store.saveMember(friend('1001'));
    await c.store.saveMember(friend('1002'));
    const result = await sendCircleRead('morning', NOW_MS, c.io(holds({ '1001': 'unreadable', '1002': 'stopped' })));
    expect(result).toMatchObject({ held: 2, unanswered: 1 });
  });

  it('writes the shared read once per slot: a later firing sends the words the first one wrote', async () => {
    const c = circle();
    await c.store.saveMember(friend('1001'));
    await c.store.saveMember(friend('1002'));
    const WORDINGS = ['Markets in Asia closed lower on the day.', 'Markets in Europe closed lower on the day.', 'Markets in Australia closed lower on the day.'];
    let written = 0;
    const texts = new Map<string, string>();
    const writer: NoteWriter = { ready: () => true, write: async () => ({ text: WORDINGS[(written += 1) - 1]!, model: 'groq:test' }) };
    const extra: Partial<BroadcastIo> = {
      writer,
      ownNoteWriter: noWriter,
      send: async (chatId, text) => {
        texts.set(chatId, text);
        return { status: 'sent' } as DeliveryRecord;
      },
    };
    await sendCircleRead('morning', NOW_MS, c.io(holds({ '1002': 'quiet' }), extra));
    await sendCircleRead('morning', RETRY_MS, c.io(holds({}), extra));
    expect(written).toBe(1);
    expect(texts.get('1001')).toContain(WORDINGS[0]);
    expect(texts.get('1002')).toContain(WORDINGS[0]);
    // The evening read is its own slot and is written afresh.
    await sendCircleRead('evening', Date.parse('2026-11-18T08:20:00Z'), c.io(holds({}), extra));
    expect(written).toBe(2);
  });

  it('honours a stop pressed while the copy was being written, and takes no claim for it', async () => {
    const c = circle();
    await c.store.saveMember(friend('1001'));
    let asked = 0;
    // Clear when the member is first looked at, stopped by the time their copy is ready to go.
    const pressedMeanwhile: BroadcastIo['held'] = async () => ((asked += 1) === 1 ? null : 'stopped');
    const result = await sendCircleRead('morning', NOW_MS, c.io(pressedMeanwhile));
    expect(asked).toBe(2);
    expect(c.sent).toEqual([]);
    expect(result).toMatchObject({ delivered: 0, failed: 0, held: 1 });
    // The claim was given back: had the account not stopped after all, a later firing could still send.
    expect(await c.store.isClaimed('read:m20261118:1001')).toBe(false);
  });

  it('honours the stop on a forced re-send and on a rehearsal too', async () => {
    const c = circle();
    await c.store.saveMember(friend('9000', { role: 'owner' }));
    await c.store.saveMember(friend('1002'));
    const stoppedOwner = holds({ '9000': 'stopped' });
    await sendCircleRead('morning', NOW_MS, c.io(stoppedOwner), { force: true });
    expect(c.sent).toEqual(['1002']);
    await sendCircleRead('morning', NOW_MS, c.io(stoppedOwner), { rehearsal: true });
    expect(c.sent).toEqual(['1002']);
  });

  it('asks nothing and sends as before when there are no accounts to ask', async () => {
    const c = circle();
    await c.store.saveMember(friend('1001'));
    expect(await sendCircleRead('morning', NOW_MS, c.io(undefined))).toMatchObject({ delivered: 1, held: 0 });
    expect(c.sent).toEqual(['1001']);
  });
});
