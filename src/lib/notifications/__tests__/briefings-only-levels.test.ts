/**
 * An account on briefings only is sent the scheduled reads, and one alert about a stock: a price level the
 * reader set, once, outside their quiet hours. Made-up rows shaped as the live tables; instants are UTC.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dispatchNotificationEvent, sweepNotifications } from '../dispatch';
import { DROP_REASONS, routeNotification } from '../router';
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationEvent, type NotificationType } from '../types';
import { baseTables, fakeSupabase, type Row } from './fake-supabase';

// 11am and 11:30pm in Sydney, and 7am the next day.
const DAY = new Date('2026-12-22T00:00:00Z');
const NIGHT = new Date('2026-12-22T12:30:00Z');
const MORNING = new Date('2026-12-22T20:00:00Z');
const SWEEP = new Date('2026-12-22T22:30:00Z'); // 9:30am
const KEY = 'reader_level:NVDA:below:120.00:2026-12-21';

const level = (now: Date, dedupeKey = KEY): Parameters<typeof dispatchNotificationEvent>[1] => ({
  userId: 'u1', type: 'watchlist_price_move', title: 'NVDA: your level', body: 'NVDA closed the hour at US$119.20, below the US$120.00 level you set.', symbol: 'NVDA', relevanceScore: 100, dedupeKey, now,
});
const tablesFor = (prefs: Row = {}) => ({
  ...baseTables(),
  user_alert_preferences: [{ user_id: 'u1', frequency: 'briefings_only', alert_mode: 'live', mute_all: false, slack_enabled: true, min_signal_score: 40, timezone: 'Australia/Sydney', quiet_hours_enabled: true, quiet_start: '23:00:00', quiet_end: '06:00:00', ...prefs }] as Row[],
});

describe('a level the reader set, on briefings only', () => {
  let sent: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    sent = vi.fn(async () => new Response('ok', { status: 200 }));
    vi.stubGlobal('fetch', sent);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('is sent once, however often the same crossing is given', async () => {
    const db = fakeSupabase(tablesFor());
    expect((await dispatchNotificationEvent(db, level(DAY))).deliveredChannels).toEqual(['slack']);
    expect(await dispatchNotificationEvent(db, level(DAY))).toMatchObject({ deduped: true, deliveredChannels: [] });
    await sweepNotifications(db, MORNING);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  // The message may have arrived before the time ran out, so a second copy is worse than none.
  it.each([['off', undefined], ['on', 'on']])('is not sent again by the sweep when the first send timed out, with recovery %s', async (_name, recovery) => {
    vi.stubEnv('DELIVERY_RECOVERY', recovery);
    sent.mockRejectedValueOnce(Object.assign(new Error('The operation was aborted due to timeout'), { name: 'TimeoutError' }));
    const db = fakeSupabase(tablesFor());
    expect((await dispatchNotificationEvent(db, level(DAY))).deliveredChannels).toEqual([]);
    expect(await sweepNotifications(db, MORNING)).toMatchObject({ retried: 0 });
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it('leaves the sweep\'s one retry as it was for an account that is not on briefings only', async () => {
    sent.mockRejectedValueOnce(new Error('timeout'));
    const db = fakeSupabase(tablesFor({ frequency: 'instant' }));
    await dispatchNotificationEvent(db, level(DAY));
    expect(await sweepNotifications(db, MORNING)).toMatchObject({ retried: 1 });
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it('waits out quiet hours, then goes once', async () => {
    const db = fakeSupabase(tablesFor());
    expect((await dispatchNotificationEvent(db, level(NIGHT))).deliveredChannels).toEqual(['held']);
    await sweepNotifications(db, new Date('2026-12-22T18:00:00Z')); // 5am in Sydney
    expect(sent).not.toHaveBeenCalled();
    // The full sweep runs once a weekday, from 9:05am in summer; an hour later here, to be past it.
    await sweepNotifications(db, SWEEP);
    await sweepNotifications(db, SWEEP);
    expect(sent).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['muted for good', { mute_all: true }],
    ['the Muted mode', { alert_mode: 'muted' }],
    ['snoozed', { muted_until: '2026-12-22T01:00:00Z' }],
    ['level alerts off', { level_alerts: false }],
    ['that name muted', { muted_symbols: ['NVDA'] }],
  ])('is not sent when the reader said no: %s', async (_name, prefs) => {
    expect((await dispatchNotificationEvent(fakeSupabase(tablesFor(prefs)), level(DAY))).deliveredChannels).toEqual([]);
    expect(sent).not.toHaveBeenCalled();
  });

  // Every kind of message the app has, but the safety ones no mute stops.
  const KINDS: NotificationType[] = ['signal_alert', 'signal_followup', 'watchlist_price_move', 'portfolio_price_move', 'portfolio_risk', 'portfolio_news', 'daily_digest', 'ai_briefing'];
  it.each(KINDS)('nothing else is: %s', async (type) => {
    const db = fakeSupabase(tablesFor());
    // A key that only looks like a level's is not one.
    for (const dedupeKey of [`${type}:NVDA:1`, 'x:reader_level:NVDA']) {
      expect(await dispatchNotificationEvent(db, { ...level(DAY, dedupeKey), type })).toMatchObject({ routeReason: 'muted all', deliveredChannels: [] });
    }
    await sweepNotifications(db, MORNING);
    expect(sent).not.toHaveBeenCalled();
  });

  it('leaves an account that is not on briefings only as it was', () => {
    const event: NotificationEvent = { id: 'e1', type: 'signal_alert', severity: 'high', userId: 'u1', triggerReason: 'x', title: 'x', body: 'x', evidenceRefs: [], relevanceScore: 100, dedupeKey: 'x', idempotencyKey: 'x', createdAt: DAY.toISOString() };
    const prefs = { ...DEFAULT_NOTIFICATION_PREFERENCES, slackEnabled: true, quietHoursEnabled: false, perStockPings: true };
    expect(routeNotification(event, prefs, { now: DAY }).deliver).toBe(true);
    expect(routeNotification(event, { ...prefs, briefingsOnly: true }, { now: DAY })).toEqual({ deliver: false, reason: DROP_REASONS.mutedAll });
  });
});
