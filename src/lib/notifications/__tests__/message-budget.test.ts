import { describe, expect, it } from 'vitest';
import { DROP_REASONS, routeNotification } from '../router';
import { buildTelegramTextForEvent } from '../telegram-templates';
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationEvent } from '../types';

const noon = { now: new Date('2026-12-07T01:00:00Z') };
const unchosen = { ...DEFAULT_NOTIFICATION_PREFERENCES, telegramEnabled: true, perStockPings: false };
const event = (dedupeKey: string, type: NotificationEvent['type'] = 'watchlist_price_move'): NotificationEvent => ({
  id: 'e1',
  type,
  userId: 'u1',
  title: 'NVDA: your level',
  body: 'NVDA closed the hour at $118.40, below the $120.00 level you set.',
  triggerReason: 'level',
  evidenceRefs: [],
  relatedEntityType: 'symbol',
  relatedEntityId: 'NVDA',
  relevanceScore: 100,
  dedupeKey,
  idempotencyKey: 'e1',
  createdAt: '2026-12-07T01:00:00Z',
});
const level = event('reader_level:NVDA:below:120.00:2026-12-07');

describe('the message budget', () => {
  it('sends no per-stock ping to a reader who never chose an alert mode', () => {
    for (const type of ['signal_alert', 'watchlist_price_move', 'portfolio_price_move'] as const) {
      expect(routeNotification(event('x', type), unchosen, noon)).toEqual({ deliver: false, reason: DROP_REASONS.perStockPingsOff });
    }
  });

  it('sends a crossed level the reader set, even then and in quiet mode', () => {
    expect(routeNotification(level, unchosen, noon).deliver).toBe(true);
    expect(routeNotification(level, { ...unchosen, alertMode: 'quiet', watchlistMovementAlerts: false }, noon).deliver).toBe(true);
    expect(routeNotification(level, { ...unchosen, muteAll: true }, noon).deliver).toBe(false);
  });

  it('is on by default and has its own switch (row 320)', () => {
    expect(DEFAULT_NOTIFICATION_PREFERENCES.levelAlerts).toBe(true);
    expect(routeNotification(level, { ...unchosen, levelAlerts: false }, noon)).toEqual({ deliver: false, reason: DROP_REASONS.levelAlertsDisabled });
    // The switch is only for this alert: the watchlist and per-stock switches do not decide it.
    expect(routeNotification(level, { ...unchosen, levelAlerts: true, watchlistMovementAlerts: false }, noon).deliver).toBe(true);
  });

  it('words it as the reader rule, with no instruction', () => {
    const text = buildTelegramTextForEvent(level);
    expect(text).toContain('level you set');
    expect(text).not.toMatch(/\b(buy|sell|trim|should|consider|review)\b/i);
  });
});
