/** Account sends reach Telegram only for a confirmed chat. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dispatchNotificationEvent } from '../dispatch';
import { fakeSupabase, type Row } from './fake-supabase';

const server = vi.hoisted(() => ({ client: null as unknown }));
vi.mock('@/lib/supabase/server', () => ({ createSupabaseServiceClient: () => server.client }));

const tables = (proofs: Row[]): Record<string, Row[]> => ({
  user_alert_preferences: [{ user_id: 'u1', quiet_hours_enabled: false, telegram_enabled: true, min_signal_score: 40 }],
  notification_channels: [{ id: 'ch-1', user_id: 'u1', channel_type: 'telegram', destination: '4242', is_active: true, is_verified: true }],
  telegram_chat_proofs: proofs,
  profiles: [],
  push_subscriptions: [],
  notification_events: [],
  notification_deliveries: [],
});

const alert = { userId: 'u1', type: 'monthly_review' as const, title: 'Your June review', body: 'Portfolio moved over the month.', relevanceScore: 100, dedupeKey: 'proof-test' };

describe('account sends to Telegram', () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  const telegramCalls = () => fetchMock.mock.calls.filter(([target]) => String(target).includes('api.telegram.org'));

  beforeEach(() => {
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'test-token');
    fetchMock = vi.fn(async () => new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    server.client = null;
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('sends nothing without this account\'s confirmation, and does not log the chat id', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const proofs of [[], [{ chat_id: '4242', user_id: 'someone-else' }]]) {
      const result = await dispatchNotificationEvent(fakeSupabase(tables(proofs)), alert);
      expect(result.deliveredChannels).not.toContain('telegram');
    }
    expect(telegramCalls()).toEqual([]);
    expect(JSON.stringify(warn.mock.calls)).toContain('telegram_not_connected');
    expect(JSON.stringify(warn.mock.calls)).not.toContain('4242');
    warn.mockRestore();
  });

  it('still sends when the client passed in may not read the confirmations', async () => {
    const data = tables([{ chat_id: '4242', user_id: 'u1' }]);
    server.client = fakeSupabase(data);
    const own = fakeSupabase(data);
    const refused: unknown = { select: () => refused, eq: () => refused, then: (done: (value: unknown) => unknown) => done({ data: null, error: { code: '42501', message: 'permission denied' } }) };
    const readers = { ...own, from: (table: string) => (table === 'telegram_chat_proofs' ? refused : own.from(table)) };
    const result = await dispatchNotificationEvent(readers as unknown as typeof own, alert);
    expect(result.deliveredChannels).toContain('telegram');
  });

  it('sends to the chat the account proved', async () => {
    const result = await dispatchNotificationEvent(fakeSupabase(tables([{ chat_id: '4242', user_id: 'u1' }])), alert);
    expect(result.deliveredChannels).toContain('telegram');
    expect(telegramCalls().length).toBeGreaterThan(0);
  });
});
