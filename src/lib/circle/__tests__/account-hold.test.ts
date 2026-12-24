import { describe, expect, it } from 'vitest';
import { buildWorldSnapshot, type DailyBars, type InstrumentMove } from '@/lib/world/compute';
import type { DeliveryRecord } from '@/lib/notifications/types';
import type { SupabaseLike } from '@/lib/subscribe-store';
import { accountHold, type AccountHold } from '../account-hold';
import { sendCircleRead, type BroadcastIo } from '../broadcast';
import type { NoteWriter } from '../reads';
import { CircleStore, type CircleMember } from '../store';
import { fakeRedis } from './fake-redis';

// Absolute instants only. 09:00 in Sydney (AEDT) on Wed 18 Nov 2026; the retry firing is 09:30.
const NOW_MS = Date.parse('2026-11-17T22:00:00Z');
const RETRY_MS = NOW_MS + 30 * 60_000;

type Row = Record<string, unknown>;

/** A database of three tables, answering the filters the hold check uses. `broken` names a table that errors. */
function database(tables: { notification_channels?: Row[]; user_alert_preferences?: Row[]; preference_profiles?: Row[] }, broken?: string): SupabaseLike {
  return {
    from: (table: string) => {
      let found: Row[] = (tables as Record<string, Row[] | undefined>)[table] ?? [];
      const query = {
        select: () => query,
        eq: (column: string, value: unknown) => ((found = found.filter((row) => row[column] === value)), query),
        in: (column: string, values: unknown[]) => ((found = found.filter((row) => values.includes(row[column]))), query),
        then: (resolve: (value: { data: Row[] | null; error: unknown }) => unknown) => resolve(table === broken ? { data: null, error: { code: '500' } } : { data: found, error: null }),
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
    ['Telegram switched off', { telegram_enabled: false }],
    ['everything muted', { mute_all: true }],
    ['alerts muted', { alert_mode: 'muted' }],
    ['a timed mute still running', { muted_until: '2026-11-18T03:00:00Z' }],
  ])('holds the read when the account has %s', async (_name, change) => {
    expect(await hold({ notification_channels: [link('1001')], user_alert_preferences: [pref(change)] })).toBe('stopped');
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

  it('holds the read when any account linked to the chat has stopped', async () => {
    const tables = { notification_channels: [link('1001', 'u1'), link('1001', 'u2')], user_alert_preferences: [pref({}, 'u1'), pref({ mute_all: true }, 'u2')] };
    expect(await hold(tables)).toBe('stopped');
  });

  it.each(['notification_channels', 'user_alert_preferences', 'preference_profiles'])('holds the read when %s cannot be read', async (table) => {
    expect(await hold({ notification_channels: [link('1001')], user_alert_preferences: [pref()] }, table)).toBe('unreadable');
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
