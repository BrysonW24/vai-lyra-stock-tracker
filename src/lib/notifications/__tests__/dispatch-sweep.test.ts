/**
 * sweepNotifications - the maintenance drainer. Proves the two previously-terminal
 * states recover: held events release for users with NO new inbound event, and a
 * failed chat delivery is retried exactly once (never looping, never re-retrying).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dispatchNotificationEvent, sweepNotifications } from '../dispatch';
import { baseTables, eventRow, fakeSupabase } from './fake-supabase';

describe('sweepNotifications', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('ok', { status: 200 })),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('releases held events for users with no new inbound event', async () => {
    const tables = baseTables();
    tables.notification_events.push(eventRow('evt-held-1'));
    tables.notification_deliveries.push({
      event_id: 'evt-held-1',
      user_id: 'u1',
      channel: 'held',
      status: 'held',
      idempotency_key: 'evt-held-1:held',
      created_at: new Date().toISOString(),
    });

    const result = await sweepNotifications(fakeSupabase(tables), new Date());

    expect(result.usersSwept).toBe(1);
    expect(result.released).toBe(1);
    const heldRow = tables.notification_deliveries.find((row) => row.channel === 'held');
    expect(heldRow?.status).toBe('released');
    const sent = tables.notification_deliveries.find(
      (row) => row.channel === 'slack' && row.status === 'sent',
    );
    expect(sent).toBeTruthy();
  });

  it('retries a failed chat delivery exactly once', async () => {
    const tables = baseTables();
    tables.notification_events.push(eventRow('evt-fail-1'));
    tables.notification_deliveries.push({
      event_id: 'evt-fail-1',
      user_id: 'u1',
      channel: 'slack',
      status: 'failed',
      idempotency_key: 'evt-fail-1:slack:ch-1',
      created_at: new Date().toISOString(),
    });

    const first = await sweepNotifications(fakeSupabase(tables), new Date());
    expect(first.retried).toBe(1);
    // The sent retry row (per-destination), not the claim marker - both keys end ':retry1'.
    const retryRow = tables.notification_deliveries.find(
      (row) => String(row.idempotency_key ?? '').endsWith(':retry1') && row.status === 'sent',
    );
    expect(retryRow?.status).toBe('sent');

    // Second sweep: the retry already happened (and succeeded) - nothing re-fires.
    const second = await sweepNotifications(fakeSupabase(tables), new Date());
    expect(second.retried).toBe(0);
  });

  it('does not retry when the retry itself failed - one retry is the ceiling', async () => {
    const tables = baseTables();
    tables.notification_events.push(eventRow('evt-fail-2'));
    tables.notification_deliveries.push(
      {
        event_id: 'evt-fail-2',
        user_id: 'u1',
        channel: 'slack',
        status: 'failed',
        idempotency_key: 'evt-fail-2:slack:ch-1',
        created_at: new Date().toISOString(),
      },
      {
        event_id: 'evt-fail-2',
        user_id: 'u1',
        channel: 'slack',
        status: 'failed',
        idempotency_key: 'evt-fail-2:slack:ch-1:retry1',
        created_at: new Date().toISOString(),
      },
    );

    const result = await sweepNotifications(fakeSupabase(tables), new Date());

    expect(result.retried).toBe(0);
  });

  it('leaves a retry parked while the user is inside quiet hours', async () => {
    const tables = baseTables();
    tables.user_alert_preferences = [
      {
        user_id: 'u1',
        quiet_hours_enabled: true,
        quiet_start: '00:00',
        quiet_end: '23:59',
        timezone: 'UTC',
        slack_enabled: true,
        min_signal_score: 40,
      },
    ];
    tables.notification_events.push(eventRow('evt-fail-3'));
    tables.notification_deliveries.push({
      event_id: 'evt-fail-3',
      user_id: 'u1',
      channel: 'slack',
      status: 'failed',
      idempotency_key: 'evt-fail-3:slack:ch-1',
      created_at: new Date().toISOString(),
    });

    const result = await sweepNotifications(fakeSupabase(tables), new Date());

    expect(result.retried).toBe(0);
    expect(
      tables.notification_deliveries.some((row) => String(row.idempotency_key ?? '').endsWith(':retry1')),
    ).toBe(false);
  });
});

describe('the day budget of scheduled messages', () => {
  beforeEach(() => void vi.stubGlobal('fetch', vi.fn(async () => new Response('ok', { status: 200 }))));
  afterEach(() => void vi.unstubAllGlobals());
  const digest = (id: string) => ({ userId: 'u1', type: 'daily_digest' as const, title: `Summary ${id}`, body: 'Figures.', dedupeKey: id });

  it('sends two scheduled summaries on one day and holds back the third', async () => {
    const tables = baseTables();
    const client = fakeSupabase(tables);
    const results = [];
    for (const id of ['a', 'b', 'c']) results.push(await dispatchNotificationEvent(client, digest(id)));
    expect(results.map((result) => result.routeReason ?? 'sent')).toEqual(['sent', 'sent', "the day's 2 scheduled messages have gone"]);
  });
  it('reads past 1,000 held and failed rows instead of silently cutting them (row 532)', async () => {
    const tables = baseTables();
    const stamp = new Date().toISOString();
    // 1,100 failed chat rows from 1,100 different events, plus one held row that sorts after them.
    for (let n = 0; n < 1100; n += 1) {
      tables.notification_events.push(eventRow(`evt-f-${n}`));
      tables.notification_deliveries.push({
        id: `d-${String(n).padStart(5, '0')}`,
        event_id: `evt-f-${n}`,
        user_id: 'u1',
        channel: 'slack',
        status: 'failed',
        idempotency_key: `evt-f-${n}:slack`,
        created_at: stamp,
      });
    }
    tables.notification_events.push(eventRow('evt-held-late'));
    tables.notification_deliveries.push({ id: 'd-zzzz', event_id: 'evt-held-late', user_id: 'u1', channel: 'held', status: 'held', idempotency_key: 'evt-held-late:held', created_at: stamp });

    const result = await sweepNotifications(fakeSupabase(tables), new Date());

    expect(result.retried).toBe(1100);
    expect(result.released).toBe(1);
  });

  describe('with delivery recovery on', () => {
    const NOW = new Date('2026-12-24T03:00:00Z');
    const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString();
    const failed = (id: string, reason: string | null, made = 20, overrides = {}) => {
      const tables = baseTables();
      tables.notification_events.push(eventRow(id, { created_at: minutesAgo(made), ...overrides }));
      tables.notification_deliveries.push({ event_id: id, user_id: 'u1', channel: 'slack', status: 'failed', error_message: reason, idempotency_key: `${id}:slack:ch-1`, created_at: minutesAgo(made) });
      return tables;
    };
    const sentText = () => vi.mocked(fetch).mock.calls.map((call) => String((call[1] as RequestInit).body));
    beforeEach(() => vi.stubEnv('DELIVERY_RECOVERY', 'on'));
    afterEach(() => vi.unstubAllEnvs());

    it('retries a refusal once, and says when the alert is from', async () => {
      const tables = failed('evt-r1', '[refused_retry] slack 429');
      expect((await sweepNotifications(fakeSupabase(tables), NOW)).retried).toBe(1);
      // 20 minutes before 2:00pm Sydney.
      expect(sentText().join(' ')).toContain('Delayed: this alert is from 1:40pm Sydney time.');
      expect((await sweepNotifications(fakeSupabase(tables), NOW)).retried).toBe(0);
    });

    it.each([
      ['an outcome that is unknown', '[unknown] slack timed out'],
      ['a refusal that is final', '[refused_final] slack 404'],
      ['a row from before the switch', 'slack 429'],
      ['a failure with no reason', null],
    ])('never sends again after %s', async (_, reason) => {
      const tables = failed('evt-r2', reason);
      expect((await sweepNotifications(fakeSupabase(tables), NOW)).retried).toBe(0);
      expect(fetch).not.toHaveBeenCalled();
      expect(tables.notification_deliveries).toHaveLength(1);
    });

    it('lets an alert go after an hour, and keeps a digest for the day', async () => {
      const alert = failed('evt-r3', '[refused_retry] slack 429', 61);
      expect((await sweepNotifications(fakeSupabase(alert), NOW)).retried).toBe(0);
      const digest = failed('evt-r4', '[refused_retry] slack 429', 300, { type: 'daily_digest' });
      expect((await sweepNotifications(fakeSupabase(digest), NOW)).retried).toBe(1);
      expect(sentText().join(' ')).not.toContain('Delayed');
    });

    it('stores the kind of a failed send, and unknown when the sender does not say', async () => {
      vi.stubGlobal('fetch', vi.fn(async () => new Response('server error', { status: 500 })));
      const tables = failed('evt-r5', '[refused_retry] slack 429');
      await sweepNotifications(fakeSupabase(tables), NOW);
      const retry = tables.notification_deliveries.find((row) => row.status === 'failed' && String(row.idempotency_key).endsWith(':retry1'));
      expect(String(retry?.error_message)).toMatch(/^\[unknown\] /);
      // The answer the public log counts from says the kind too.
      expect((await sweepNotifications(fakeSupabase(failed('evt-r5b', '[refused_retry] slack 429')), NOW)).errors[0]).toMatch(/^\[unknown\] /);
    });

    it('releases nothing when asked for retries only', async () => {
      const tables = failed('evt-r6', '[refused_retry] slack 429');
      tables.notification_events.push(eventRow('evt-held-9'));
      tables.notification_deliveries.push({ event_id: 'evt-held-9', user_id: 'u1', channel: 'held', status: 'held', idempotency_key: 'evt-held-9:held', created_at: minutesAgo(5) });
      const result = await sweepNotifications(fakeSupabase(tables), NOW, { retriesOnly: true });
      expect(result).toMatchObject({ released: 0, retried: 1 });
      expect(tables.notification_deliveries.find((row) => row.channel === 'held')?.status).toBe('held');
    });
  });

  it('with recovery off, retries a failure whatever its reason, as before', async () => {
    const tables = baseTables();
    tables.notification_events.push(eventRow('evt-old-1'));
    tables.notification_deliveries.push({ event_id: 'evt-old-1', user_id: 'u1', channel: 'slack', status: 'failed', error_message: 'slack timed out', idempotency_key: 'evt-old-1:slack:ch-1', created_at: new Date().toISOString() });
    expect((await sweepNotifications(fakeSupabase(tables), new Date())).retried).toBe(1);
    expect(String(vi.mocked(fetch).mock.calls[0]![1]!.body)).not.toContain('Delayed');
  });
});
