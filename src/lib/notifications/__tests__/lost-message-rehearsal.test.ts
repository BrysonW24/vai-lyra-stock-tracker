/**
 * An alert that did not arrive, from the first try to the last, with delivery recovery on. The sender, the
 * retry pass and STOP are the real ones; only Telegram and the database are made up, so nothing leaves the test.
 * The friends read is rehearsed the same way in circle.test.ts, and a scheduled read in briefing-edition.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dispatchNotificationEvent, sweepNotifications } from '../dispatch';
import { disconnectChat } from '../telegram-pairing';
import { baseTables, fakeSupabase } from './fake-supabase';
import { fakeTelegram, type Answer } from './fake-telegram';

const CHAT = '5550001';
// 1:40pm in Sydney (AEDT) on Thu 24 Dec 2026, and the retry pass at seven minutes past the hour.
const ALERT_AT = new Date('2026-12-24T02:40:00Z');
const PASS_AT = new Date('2026-12-24T03:07:00Z');

/** One reader on Telegram, and what Telegram says to each send, in order. */
function reader(...answers: Answer[]) {
  const tables = baseTables();
  tables.user_alert_preferences[0] = { ...tables.user_alert_preferences[0], slack_enabled: false, telegram_enabled: true };
  tables.notification_channels[0] = { id: 'ch-1', user_id: 'u1', channel_type: 'telegram', destination: CHAT, is_active: true, is_verified: true };
  tables.telegram_chat_proofs = [{ user_id: 'u1', chat_id: CHAT }];
  const telegram = fakeTelegram([0], answers);
  vi.stubGlobal('fetch', telegram.fetch);
  const client = fakeSupabase(tables);
  const alert = () => dispatchNotificationEvent(client, { userId: 'u1', type: 'signal_alert', title: 'NVDA signal', body: 'NVDA entered the reset band.', symbol: 'NVDA', dedupeKey: 'signal:nvda:1', now: new Date() });
  const pass = (at: Date = PASS_AT) => {
    vi.setSystemTime(at);
    return sweepNotifications(client, at, { retriesOnly: true });
  };
  /** The failed tries, by the kind stored with each. */
  const failures = () => tables.notification_deliveries.filter((row) => row.channel === 'telegram' && row.status === 'failed').map((row) => /^\[(\w+)\]/.exec(String(row.error_message))?.[1]);
  return { client, tables, telegram, alert, pass, failures };
}

describe('an alert that did not arrive, with delivery recovery on', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: ALERT_AT, toFake: ['Date'] });
    vi.stubEnv('DELIVERY_RECOVERY', 'on');
    vi.stubEnv('TELEGRAM_BOT_TOKEN', '123456:test-token-never-real');
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('goes once more when Telegram said not now, and says when it is from', async () => {
    const r = reader('busy');
    await r.alert();
    expect(r.telegram.delivered).toHaveLength(0);
    expect((await r.pass()).retried).toBe(1);
    await r.pass();
    expect(r.telegram.delivered).toHaveLength(1);
    expect(r.telegram.delivered[0]!.text).toContain('Delayed: this alert is from 1:40pm Sydney time.');
  });

  it('is not sent again when the reader has blocked the bot', async () => {
    const r = reader('blocked');
    await r.alert();
    expect((await r.pass()).retried).toBe(0);
    expect(r.telegram.bodies).toHaveLength(1);
    expect(r.failures()).toEqual(['refused_final']);
  });

  it.each([
    ['timed out, arrived', 1],
    ['timed out, lost', 0],
  ] as const)('is never sent again after a time-out (%s), and is kept as unknown', async (answer, onThePhone) => {
    const r = reader(answer);
    await r.alert();
    expect((await r.pass()).retried).toBe(0);
    expect(r.telegram.bodies).toHaveLength(1);
    expect(r.telegram.delivered).toHaveLength(onThePhone);
    expect(r.failures()).toEqual(['unknown']);
  });

  it('is on the phone once when the same alert is raised twice and two retry passes meet', async () => {
    const r = reader('busy');
    await r.alert();
    expect(await r.alert()).toMatchObject({ deduped: true });
    await Promise.all([r.pass(), r.pass()]);
    expect(r.telegram.delivered).toHaveLength(1);
  });

  it('does not follow a reader who sent STOP before the second try', async () => {
    const r = reader('busy');
    await r.alert();
    expect(await disconnectChat(r.client, CHAT, new Date())).toBe('u1');
    expect((await r.pass()).retried).toBe(0);
    expect(r.telegram.bodies).toHaveLength(1);
  });
});
