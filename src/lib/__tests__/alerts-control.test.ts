/**
 * The Alerts control (Lyra-comms N1 and Q1): On, Quiet hours, Muted, read from what is stored and
 * written only on a tap. Every stored value keeps sending what it sent, and the router proves it.
 */
import { describe, expect, it } from 'vitest';
import type { AlertMode } from '@/lib/alert-prefs';
import {
  accountAlertsChoice,
  accountAlertsPatch,
  alertsChoice,
  alertsChoicePatch,
  onlyImportant,
  onlyImportantPatch,
  type AlertsChoice,
} from '@/lib/alerts-control';
import { buildDedupeKey, buildIdempotencyKey, routeNotification } from '@/lib/notifications/router';
import { DEFAULT_NOTIFICATION_PREFERENCES, type NotificationEvent, type NotificationPreferences, type NotificationType } from '@/lib/notifications/types';

describe('the control reads what this device holds (account menu, header badge)', () => {
  // [stored mode, quiet hours on, chosen, what the control shows, the switch]
  const rows: Array<[AlertMode, boolean, boolean, AlertsChoice | null, boolean]> = [
    ['live', true, true, 'quiet-hours', false],
    ['live', false, true, 'on', false],
    ['quiet', true, true, 'quiet-hours', true],
    ['quiet', false, true, 'on', true],
    ['custom', true, true, 'quiet-hours', false],
    ['custom', false, true, 'on', false],
    ['muted', true, true, 'muted', false],
    ['muted', false, true, 'muted', false],
    ['live', true, false, null, false],
    ['quiet', false, false, null, false],
  ];
  it.each(rows)('%s with quiet hours %s, chosen %s, shows %s', (mode, quietHoursEnabled, modeChosen, shown, important) => {
    expect(alertsChoice({ mode, quietHoursEnabled, modeChosen })).toBe(shown);
    expect(onlyImportant({ mode, modeChosen })).toBe(important);
  });
});

describe('the control reads what the account holds (Notifications)', () => {
  const later = new Date(Date.now() + 3_600_000).toISOString();
  // [what /api/notifications returns, the running snooze, what the control shows]
  const rows: Array<[string, { alertMode: AlertMode; perStockPings: boolean; muteAll: boolean; quietHoursEnabled: boolean }, string | null, AlertsChoice | null]> = [
    ['never chose', { alertMode: 'live', perStockPings: false, muteAll: false, quietHoursEnabled: true }, null, null],
    ['live, quiet hours on', { alertMode: 'live', perStockPings: true, muteAll: false, quietHoursEnabled: true }, null, 'quiet-hours'],
    ['live, quiet hours off', { alertMode: 'live', perStockPings: true, muteAll: false, quietHoursEnabled: false }, null, 'on'],
    ['quiet', { alertMode: 'quiet', perStockPings: true, muteAll: false, quietHoursEnabled: true }, null, 'quiet-hours'],
    ['custom', { alertMode: 'custom', perStockPings: true, muteAll: false, quietHoursEnabled: false }, null, 'on'],
    ['muted', { alertMode: 'muted', perStockPings: false, muteAll: true, quietHoursEnabled: true }, null, 'muted'],
    ['a snooze over live, which is not Muted', { alertMode: 'live', perStockPings: true, muteAll: true, quietHoursEnabled: false }, later, 'on'],
    ['a mute with no end time over quiet', { alertMode: 'quiet', perStockPings: true, muteAll: true, quietHoursEnabled: true }, null, 'muted'],
  ];
  it.each(rows)('%s', (_name, account, snoozedUntil, shown) => {
    expect(accountAlertsChoice(account, snoozedUntil)).toBe(shown);
  });
});

describe('a tap writes only what it says', () => {
  it('On and Quiet hours turn quiet hours off and on, and keep the only-the-important-ones switch', () => {
    expect(alertsChoicePatch('on', { mode: 'quiet', modeChosen: true })).toEqual({ mode: 'quiet', quietHoursEnabled: false });
    expect(alertsChoicePatch('quiet-hours', { mode: 'quiet', modeChosen: true })).toEqual({ mode: 'quiet', quietHoursEnabled: true });
    expect(alertsChoicePatch('on', { mode: 'live', modeChosen: true })).toEqual({ mode: 'live', quietHoursEnabled: false });
    expect(accountAlertsPatch('on', { alertMode: 'quiet' })).toEqual({ alertMode: 'quiet', muteAll: false, quietHoursEnabled: false });
    expect(accountAlertsPatch('quiet-hours', { alertMode: 'live' })).toEqual({ alertMode: 'live', muteAll: false, quietHoursEnabled: true });
  });

  it('either one unmutes, and Custom becomes Live, which it always sent the same as', () => {
    expect(alertsChoicePatch('quiet-hours', { mode: 'muted', modeChosen: true })).toEqual({ mode: 'live', quietHoursEnabled: true });
    expect(alertsChoicePatch('on', { mode: 'custom', modeChosen: true })).toEqual({ mode: 'live', quietHoursEnabled: false });
    expect(accountAlertsPatch('on', { alertMode: 'muted' })).toEqual({ alertMode: 'live', muteAll: false, quietHoursEnabled: false });
    expect(accountAlertsPatch('quiet-hours', { alertMode: 'custom' })).toEqual({ alertMode: 'live', muteAll: false, quietHoursEnabled: true });
  });

  it('a first choice is Live, even when this device still holds another account\'s Quiet', () => {
    expect(alertsChoicePatch('on', { mode: 'quiet', modeChosen: false })).toEqual({ mode: 'live', quietHoursEnabled: false });
  });

  it('Muted names neither quiet hours nor a snooze', () => {
    expect(alertsChoicePatch('muted', { mode: 'quiet', modeChosen: true })).toEqual({ mode: 'muted' });
    expect(accountAlertsPatch('muted', { alertMode: 'quiet' })).toEqual({ alertMode: 'muted', muteAll: true });
  });

  it('no tap ever names a snooze, so a running one keeps running', () => {
    const patches = [
      ...(['on', 'quiet-hours', 'muted'] as const).flatMap((choice) => [
        alertsChoicePatch(choice, { mode: 'live', modeChosen: true }),
        accountAlertsPatch(choice, { alertMode: 'live' }),
      ]),
      onlyImportantPatch(true),
      onlyImportantPatch(false),
    ];
    for (const patch of patches) expect(patch).not.toHaveProperty('mutedUntil');
  });

  it('the switch sends the mode alone: it never unmutes and never touches quiet hours', () => {
    expect(onlyImportantPatch(true)).toEqual({ alertMode: 'quiet' });
    expect(onlyImportantPatch(false)).toEqual({ alertMode: 'live' });
  });
});

describe('what is sent stays the same (the router)', () => {
  const at = new Date('2026-06-11T04:00:00Z'); // 2pm in Sydney, outside the default quiet hours
  function event(type: NotificationType, relevanceScore: number): NotificationEvent {
    return {
      id: `evt-${type}-${relevanceScore}`,
      type,
      userId: 'user-1',
      triggerReason: 'test',
      title: 'NVDA',
      body: 'NVDA moved.',
      evidenceRefs: [],
      relatedEntityType: 'symbol',
      relatedEntityId: 'NVDA',
      relevanceScore,
      dedupeKey: buildDedupeKey(type, 'NVDA', '2026-06-11'),
      idempotencyKey: buildIdempotencyKey(`evt-${type}`, 'telegram'),
      createdAt: at.toISOString(),
    };
  }
  const events = [
    event('signal_alert', 90),
    event('signal_alert', 60),
    event('portfolio_risk', 70),
    event('portfolio_price_move', 70),
    event('watchlist_price_move', 70),
    event('theme_breakout', 70),
    event('daily_digest', 70),
  ];
  function account(overrides: Partial<NotificationPreferences>): NotificationPreferences {
    return { ...DEFAULT_NOTIFICATION_PREFERENCES, telegramEnabled: true, perStockPings: true, ...overrides };
  }
  const night = new Date('2026-06-11T13:00:00Z'); // 11pm in Sydney, inside them
  const sent = (prefs: NotificationPreferences, now = at) => events.map((e) => routeNotification(e, prefs, { now }));

  it('Custom sends exactly what Live sends, so writing Live for it on a tap changes nothing', () => {
    for (const quietHoursEnabled of [true, false]) {
      for (const now of [at, night]) {
        expect(sent(account({ alertMode: 'custom', quietHoursEnabled }), now)).toEqual(sent(account({ alertMode: 'live', quietHoursEnabled }), now));
      }
    }
  });

  it('a Quiet reader who taps On still gets only the important ones', () => {
    const before = account({ alertMode: 'quiet', quietHoursEnabled: true });
    const after = account({ ...before, ...accountAlertsPatch('on', before) });
    expect(after.alertMode).toBe('quiet');
    // A strong setup, portfolio risk and the digest; not a weaker setup, a price move or a theme.
    expect(sent(after).map((decision) => decision.deliver)).toEqual([true, false, true, false, false, false, true]);
    expect(sent(after)).toEqual(sent(before));
  });
});
