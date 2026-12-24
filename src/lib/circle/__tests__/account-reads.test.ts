import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeSupabase, type Row } from '@/lib/notifications/__tests__/fake-supabase';
import type { SendTelegramOptions } from '@/lib/notifications/telegram';
import { parseActionData, runAction } from '@/lib/notifications/telegram-actions';
import type { DeliveryRecord } from '@/lib/notifications/types';
import { buildWorldSnapshot, type DailyBars, type InstrumentMove } from '@/lib/world/compute';
import { ANNOUNCEMENT, sendAccountReads, type AccountReadsIo } from '../account-reads';
import type { NoteWriter } from '../reads';
import { CircleStore, type CircleMember } from '../store';
import { fakeRedis } from './fake-redis';

// Wed 18 Nov 2026 in Sydney (AEDT): 08:30, 09:00 and 09:30.
const BEFORE = Date.parse('2026-11-17T21:30:00Z');
const NINE = Date.parse('2026-11-17T22:00:00Z');
const HALF_PAST = Date.parse('2026-11-17T22:30:00Z');
const SHARED = 'Markets in Asia closed lower on the day.';
const TOLD = { marketReads: { on: true, toldAt: '2026-11-01T00:00:00Z' } };

beforeEach(() => vi.stubEnv('ACCOUNT_READS_ENABLED', '1'));
afterEach(() => vi.unstubAllEnvs());

function board(symbols = 20) {
  const start = Date.parse('2026-07-01T01:00:00Z') / 1000;
  const series: DailyBars = { closes: [...Array.from({ length: 69 }, () => 100), 97], times: Array.from({ length: 70 }, (_, i) => start + i * 86_400), timezone: 'Asia/Tokyo', period: null };
  const names = ['^N225', '^KS11', '^HSI', '000001.SS', '^TWII', '2330.TW', '005930.KS', '000660.KS', '8035.T', '6857.T', '0700.HK', '^STOXX', '^GDAXI', '^FTSE', 'ASML.AS', 'SAP.DE', '^GSPC', '^NDX', '^SOX', '^AXJO'];
  return buildWorldSnapshot(new Map(names.slice(0, symbols).map((name) => [name, series])), NINE);
}

/** One connected, proven account per id; `pref` and `profile` are what that person has saved. */
function tables(people: Array<{ id: string; pref?: Row; profile?: Row | null; proven?: boolean }>): Record<string, Row[]> {
  return {
    notification_channels: people.map(({ id }) => ({ user_id: id, channel_type: 'telegram', destination: `10${id}`, is_active: true, is_verified: true })),
    telegram_chat_proofs: people.filter((person) => person.proven !== false).map(({ id }) => ({ chat_id: `10${id}`, user_id: id })),
    user_alert_preferences: people.map(({ id, pref }) => ({ user_id: id, ...pref })),
    preference_profiles: people.filter((person) => person.profile !== null).map(({ id, profile }) => ({ user_id: id, profile: profile ?? TOLD })),
    portfolio_positions: people.map(({ id }) => ({ user_id: id, symbol: 'MSFT', is_active: true })),
    watchlist_items: people.map(({ id }) => ({ user_id: id, symbol: 'NVDA', is_active: true })),
    notification_events: [],
    notification_deliveries: [],
  };
}

interface Sent {
  chatId: string;
  text: string;
  options?: SendTelegramOptions;
}

function rig(data: Record<string, Row[]>, extra: Partial<AccountReadsIo> = {}) {
  const sent: Sent[] = [];
  const writer: NoteWriter = { ready: () => true, write: async () => ({ text: SHARED, model: 'groq:test' }) };
  const moves = board().moves;
  const io: AccountReadsIo = {
    client: fakeSupabase(data) as unknown as AccountReadsIo['client'],
    store: new CircleStore(fakeRedis().redis),
    send: async (chatId, text, _key, options) => {
      sent.push({ chatId, text, options });
      return { status: 'sent' } as DeliveryRecord;
    },
    snapshot: async () => board(),
    headlines: async () => [],
    ipos: async () => [],
    holdings: async (symbols) => symbols.map((symbol): InstrumentMove => ({ ...moves[0]!, symbol, label: symbol })),
    writer,
    updatesUrl: 'https://lyra.example/updates',
    appUrl: 'https://lyra.example',
    ...extra,
  };
  return { io, sent };
}

const buttons = (message: Sent) => ((message.options?.replyMarkup as { inline_keyboard: Array<Array<{ text: string }>> }).inline_keyboard.flat().map((button) => button.text));

describe('the morning and evening read for connected accounts', () => {
  it('sends nothing while it is switched off', async () => {
    vi.stubEnv('ACCOUNT_READS_ENABLED', '');
    const { io, sent } = rig(tables([{ id: '1' }]));
    expect((await sendAccountReads(NINE, io)).status).toBe('off');
    expect(sent).toHaveLength(0);
  });

  it('sends at the reader’s own message time, once, with their names, buttons and a history record', async () => {
    const data = tables([{ id: '1' }, { id: '2', profile: { ...TOLD, schedule: { morning: '10:00' } } }]);
    const { io, sent } = rig(data);
    expect((await sendAccountReads(BEFORE, io)).status).toBe('nobody_due');
    const first = await sendAccountReads(NINE, io);
    expect(first.delivered).toBe(1);
    expect(sent.map((message) => message.chatId)).toEqual(['101']);
    expect(sent[0]!.text).toContain('Lyra morning read');
    expect(sent[0]!.text).toContain('MSFT');
    expect(sent[0]!.text).toContain('NVDA');
    expect(sent[0]!.text).not.toContain('Reply with any question');
    expect(buttons(sent[0]!)).toEqual(['Why?', 'Mute a name', 'Less like this', 'Open in Lyra', 'Stop these reads']);
    expect((await sendAccountReads(HALF_PAST, io)).delivered).toBe(0);
    expect(sent).toHaveLength(1);
    expect(data.notification_events).toMatchObject([{ user_id: '1', type: 'market_read', title: 'Morning read' }]);
    expect(data.notification_events![0]!.body).not.toContain('<b>');
    expect(data.notification_deliveries).toMatchObject([{ user_id: '1', status: 'sent', channel: 'telegram' }]);
  });

  it('holds a time inside quiet hours until they end', async () => {
    const data = tables([{ id: '1', pref: { quiet_hours_enabled: true, quiet_start: '22:00:00', quiet_end: '09:30:00' } }]);
    const { io, sent } = rig(data);
    await sendAccountReads(NINE, io);
    expect(sent).toHaveLength(0);
    await sendAccountReads(HALF_PAST, io);
    expect(sent).toHaveLength(1);
  });

  it('leaves out anyone muted, snoozed, switched off, unproven or with the reads off, and muted names', async () => {
    const { io, sent } = rig(
      tables([
        { id: '1', pref: { mute_all: true } },
        { id: '2', pref: { muted_until: '2026-12-01T00:00:00Z' } },
        { id: '3', pref: { telegram_enabled: false } },
        { id: '4', proven: false },
        { id: '5', profile: { marketReads: { on: false, toldAt: null } } },
        { id: '6', profile: { ...TOLD, schedule: { morning: null } } },
        { id: '7', pref: { muted_symbols: ['NVDA'] } },
      ]),
    );
    await sendAccountReads(NINE, io);
    expect(sent.map((message) => message.chatId)).toEqual(['107']);
    expect(sent[0]!.text).not.toContain('NVDA');
  });

  it('leaves a chat that is in the circle to the circle', async () => {
    const store = new CircleStore(fakeRedis().redis);
    const member: CircleMember = { chatId: '101', name: 'Friend', role: 'member', joinedAt: '2026-11-01T00:00:00Z', topics: [], capTiers: [], holdings: [], reads: { morning: true, evening: true }, paused: false };
    await store.saveMember(member);
    const { io, sent } = rig(tables([{ id: '1' }]), { store });
    await sendAccountReads(NINE, io);
    expect(sent).toHaveLength(0);
  });

  it('skips the morning after the reader’s own guide already arrived', async () => {
    const data = tables([{ id: '1' }]);
    data.notification_events!.push({ user_id: '1', dedupe_key: 'reader_guide:morning:1:2026-11-18', created_at: '2026-11-17T21:30:00Z' });
    const { io, sent } = rig(data);
    expect((await sendAccountReads(NINE, io)).skipped).toBe(1);
    expect(sent).toHaveLength(0);
  });

  it('tells someone already connected once, and reads to them from the next slot', async () => {
    const data = tables([{ id: '1', profile: null }]);
    const { io, sent } = rig(data);
    expect((await sendAccountReads(NINE, io)).announced).toBe(1);
    await sendAccountReads(HALF_PAST, io);
    expect(sent.map((message) => message.text)).toEqual([ANNOUNCEMENT]);
    expect(buttons(sent[0]!)).toEqual(['Stop these reads']);
    expect(data.preference_profiles).toMatchObject([{ user_id: '1', profile: { marketReads: { on: true } } }]);
    await sendAccountReads(Date.parse('2026-11-18T10:00:00Z'), io);
    expect(sent[1]!.text).toContain('Lyra evening read');
  });

  it('sends nothing on a thin board and tries again later', async () => {
    let symbols = 3;
    const { io, sent } = rig(tables([{ id: '1' }]), { snapshot: async () => board(symbols) });
    expect((await sendAccountReads(NINE, io)).status).toBe('board_unreadable');
    expect(sent).toHaveLength(0);
    symbols = 20;
    await sendAccountReads(HALF_PAST, io);
    expect(sent).toHaveLength(1);
  });

  it('gives a failed send back to the next firing', async () => {
    let status = 'failed';
    const data = tables([{ id: '1' }]);
    const { io } = rig(data, { send: async () => ({ status, errorMessage: 'telegram: sendMessage 500' }) as DeliveryRecord });
    expect((await sendAccountReads(NINE, io)).failed).toBe(1);
    expect(data.notification_events).toHaveLength(0);
    status = 'sent';
    expect((await sendAccountReads(HALF_PAST, io)).delivered).toBe(1);
  });

  it('with delivery recovery on, a read that timed out is not sent again and a refused one is', async () => {
    vi.stubEnv('DELIVERY_RECOVERY', 'on');
    let result: Partial<DeliveryRecord> = { status: 'failed', failureKind: 'unknown', errorMessage: 'telegram sendMessage timed out after 20000ms' };
    const timedOut = rig(tables([{ id: '1' }]), { send: async () => result as DeliveryRecord });
    expect((await sendAccountReads(NINE, timedOut.io)).failed).toBe(1);
    result = { status: 'sent' };
    expect((await sendAccountReads(HALF_PAST, timedOut.io)).delivered).toBe(0);

    result = { status: 'failed', failureKind: 'refused_retry', errorMessage: 'telegram sendMessage 429: Too Many Requests' };
    const refused = rig(tables([{ id: '1' }]), { send: async () => result as DeliveryRecord });
    expect((await sendAccountReads(NINE, refused.io)).failed).toBe(1);
    result = { status: 'sent' };
    expect((await sendAccountReads(HALF_PAST, refused.io)).delivered).toBe(1);
  });

  it('rehearses to owners only, even while switched off, and claims nothing', async () => {
    vi.stubEnv('ACCOUNT_READS_ENABLED', '');
    const store = new CircleStore(fakeRedis().redis);
    await store.saveMember({ chatId: '102', name: 'Owner', role: 'owner', joinedAt: '2026-11-01T00:00:00Z', topics: [], capTiers: [], holdings: [], reads: { morning: true, evening: true }, paused: false });
    const data = tables([{ id: '1' }, { id: '2' }]);
    const { io, sent } = rig(data, { store });
    await sendAccountReads(BEFORE, io, { rehearsal: 'evening' });
    expect(sent.map((message) => message.chatId)).toEqual(['102']);
    expect(sent[0]!.text).toContain('Rehearsal');
    expect(data.notification_events).toHaveLength(0);
  });

  it('stops with one tap, and stays stopped', async () => {
    const data = tables([{ id: '1' }]);
    const { io, sent } = rig(data);
    const action = parseActionData('act:noreads');
    expect(action).toEqual({ what: 'noreads' });
    const reply = await runAction(action!, { client: io.client, chatId: '101', base: 'https://lyra.example', now: new Date(NINE) });
    expect(reply.text).toContain('are off');
    await sendAccountReads(NINE, io);
    expect(sent).toHaveLength(0);
  });
});

describe('one person\'s failing step', () => {
  const three = () => tables([{ id: '1' }, { id: '2' }, { id: '3' }]);
  const chats = (sent: Sent[]) => sent.map((message) => message.chatId);

  /** The database as it is, except that one person's saved messages cannot be read while `broken` says so. */
  function guideCheckFails(io: AccountReadsIo, userId: string, broken: () => boolean): AccountReadsIo['client'] {
    const whole = io.client as unknown as { from: (table: string) => { eq: (column: string, value: unknown) => unknown } };
    const from = (table: string) => {
      const query = whole.from(table);
      const eq = query.eq.bind(query);
      if (table === 'notification_events') {
        query.eq = (column, value) => {
          if (broken() && column === 'user_id' && value === userId) throw new Error('database gone');
          return eq(column, value);
        };
      }
      return query;
    };
    return { from } as unknown as AccountReadsIo['client'];
  }

  it('does not hold back the people after them, ends the run as an error, and nobody is sent twice', async () => {
    let broken = true;
    const { io, sent } = rig(three());
    const run = { ...io, client: guideCheckFails(io, '1', () => broken) };
    await expect(sendAccountReads(NINE, run)).rejects.toThrow('database gone');
    expect(chats(sent)).toEqual(['102', '103']);

    broken = false;
    expect((await sendAccountReads(HALF_PAST, run)).delivered).toBe(1);
    expect(chats(sent)).toEqual(['102', '103', '101']);
    await sendAccountReads(HALF_PAST, run);
    expect(sent).toHaveLength(3);
  });

  it('gives the copy back when it failed before the send, so a later firing sends it once', async () => {
    let broken = true;
    const short = {
      prepare: async () => ({
        fullReadUrl: 'https://lyra.example/updates',
        for: () => {
          if (broken) {
            broken = false;
            throw new Error('could not be made');
          }
          return null;
        },
      }),
      gone: async () => null,
    };
    const { io, sent } = rig(three(), { short });
    await expect(sendAccountReads(NINE, io)).rejects.toThrow('could not be made');
    expect(chats(sent)).toEqual(['102', '103']);
    await sendAccountReads(HALF_PAST, io);
    await sendAccountReads(HALF_PAST, io);
    expect(chats(sent)).toEqual(['102', '103', '101']);
  });

  it('keeps the claim when the step after the send failed: that person already has the read', async () => {
    let counted = 0;
    const count = async () => {
      counted += 1;
      if (counted === 1) throw new Error('count not saved');
    };
    const { io, sent } = rig(three(), { count });
    await expect(sendAccountReads(NINE, io)).rejects.toThrow('count not saved');
    expect(chats(sent)).toEqual(['101', '102', '103']);
    await sendAccountReads(HALF_PAST, io);
    expect(sent).toHaveLength(3);
  });

  it('tries what everyone shares once, not once for each person', async () => {
    let tries = 0;
    const snapshot = async () => {
      tries += 1;
      throw new Error('board gone');
    };
    const { io, sent } = rig(three(), { snapshot });
    await expect(sendAccountReads(NINE, io)).rejects.toThrow('board gone');
    expect(tries).toBe(1);
    expect(sent).toHaveLength(0);
  });
});
