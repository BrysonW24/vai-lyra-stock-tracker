import { BRIEFINGS_ONLY } from '@/lib/notifications/briefing-mode';

/**
 * One word for whether alerts about a single stock go out, shared by the header badge, Home and
 * Notifications so the three always agree for the same settings.
 *
 * The order is the senders' own. A lasting mute comes first: it stops stock alerts
 * (src/lib/notifications/router.ts) and the scheduled briefs too (src/lib/circle/send-edition.ts skips
 * mute_all and alert_mode 'muted'), so briefs only plus a mute is Alerts off, never Briefs only. A running
 * snooze also skips the briefs, so under briefs only it is Alerts off until it ends. Then briefings only,
 * which stops every stock alert (workers/stock_scanner/alert_engine.py should_send_alert), then the
 * account's alerts switch, then an account that never chose a mode. Quiet hours hold alerts inside
 * the window; they do not turn them off, so the word stays "Alerts on" and the times go in the title.
 * How many names are watched does not change the word: the setting is the same with none.
 */
export type AlertStatusWord = 'Briefs only' | 'Alerts off' | 'Not set' | 'Alerts on';

export interface AlertStatusFacts {
  /** frequency = briefings_only: the scheduled briefs arrive, no stock alerts. */
  briefsOnly: boolean;
  /** Muted with no end time. */
  muted: boolean;
  /** A snooze is running. Outside briefs only it is shown on its own, beside the word. */
  snoozed?: boolean;
  /** alerts_enabled is false. */
  stockAlertsOff: boolean;
  /** The account chose a mode; until then single-stock pings stay off. */
  modeChosen: boolean;
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
}

export interface AlertStatus {
  word: AlertStatusWord;
  /** Single-stock alerts can go out. */
  on: boolean;
  /** The longer form for a tooltip: "Alerts on, quiet 23:00 to 06:00". */
  title: string;
  /** The account is on briefs only, so a mute or a snooze stops the briefs as well. */
  briefsOnly: boolean;
}

export function alertStatus(facts: AlertStatusFacts): AlertStatus {
  const briefsOnly = facts.briefsOnly;
  const off = (title: string): AlertStatus => ({ word: 'Alerts off', on: false, title, briefsOnly });
  if (facts.muted) return off(briefsOnly ? 'Alerts off, briefs stopped too' : 'Alerts off');
  if (briefsOnly && facts.snoozed) return off('Alerts off, briefs not sent until the snooze ends');
  if (briefsOnly) return { word: 'Briefs only', on: false, title: 'Briefs only, no stock alerts', briefsOnly };
  if (facts.stockAlertsOff) return off('Alerts off');
  if (!facts.modeChosen) return { word: 'Not set', on: false, title: 'Alerts not set', briefsOnly };
  const title = facts.quietHoursEnabled ? `Alerts on, quiet ${facts.quietStart} to ${facts.quietEnd}` : 'Alerts on';
  return { word: 'Alerts on', on: true, title, briefsOnly };
}

/** The stored row, as Home reads it. */
export interface AlertStatusRow {
  frequency?: string | null;
  alerts_enabled?: boolean | null;
  alert_mode?: string | null;
  mute_all?: boolean | null;
  muted_until?: string | null;
  quiet_hours_enabled?: boolean | null;
  quiet_start?: string | null;
  quiet_end?: string | null;
}

const hhmm = (value: string | null | undefined, fallback: string) => (value ? value.slice(0, 5) : fallback);

/**
 * The same facts from the stored row. A mute with no running snooze is Muted, as the header reads the
 * account; a running snooze is not. The defaults are the notification defaults the API answers with.
 */
export function alertFactsFromRow(
  row: AlertStatusRow | null,
  defaults: { instantAlerts: boolean; quietHoursEnabled: boolean; quietStart: string; quietEnd: string },
  now = Date.now(),
): AlertStatusFacts {
  const snoozed = Boolean(row?.muted_until && Date.parse(row.muted_until) > now);
  return {
    briefsOnly: row?.frequency === BRIEFINGS_ONLY,
    muted: row?.alert_mode === 'muted' || (row?.mute_all === true && !snoozed),
    snoozed,
    stockAlertsOff: (row?.alerts_enabled ?? defaults.instantAlerts) === false,
    modeChosen: ['live', 'quiet', 'custom', 'muted'].includes(row?.alert_mode ?? ''),
    quietHoursEnabled: row?.quiet_hours_enabled ?? defaults.quietHoursEnabled,
    quietStart: hhmm(row?.quiet_start, defaults.quietStart),
    quietEnd: hhmm(row?.quiet_end, defaults.quietEnd),
  };
}

/** Why a level the reader sets sends no alert, in the senders' order (should_send_alert_to_user, then router.ts isReaderLevel). */
export type LevelHold = 'briefs' | 'paused' | 'nowhere' | 'off' | 'name';

/** Said wherever a level is set or listed, here and on Telegram, so nobody waits for an alert that will not come. */
export const LEVEL_HELD: Record<LevelHold, string> = {
  briefs: 'Your account gets the daily reads only, so no alert will be sent.',
  paused: 'Your alerts are paused, so no alert will be sent.',
  nowhere: 'No place is connected, so no alert will be sent.',
  off: 'Your price level alerts are off, so no alert will be sent.',
  name: 'Your alerts about this name are off, so no alert will be sent.',
};

/** The same words after what is still done: the price itself is saved. */
export const savedButHeld = (held: string) => `Lyra saves this price, but ${held.charAt(0).toLowerCase()}${held.slice(1)}`;

export function levelHold(
  row: (AlertStatusRow & { level_alerts?: boolean | null }) | null,
  defaults: Parameters<typeof alertFactsFromRow>[1],
  now = Date.now(),
): LevelHold | null {
  const facts = alertFactsFromRow(row, defaults, now);
  if (facts.muted || facts.snoozed) return 'paused';
  if (facts.briefsOnly) return 'briefs';
  if (facts.stockAlertsOff) return 'paused';
  return row?.level_alerts === false ? 'off' : null;
}
