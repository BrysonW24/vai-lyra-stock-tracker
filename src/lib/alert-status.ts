import { BRIEFINGS_ONLY } from '@/lib/notifications/briefing-mode';

/**
 * One word for whether alerts about a single stock go out, shared by the header badge, Home and
 * Notifications so the three always agree for the same settings.
 *
 * The order is the sender's own (workers/stock_scanner/alert_engine.py should_send_alert, then
 * src/lib/notifications/router.ts): briefings only stops every stock alert first, then a mute, then
 * the account's alerts switch, then an account that never chose a mode. Quiet hours hold alerts inside
 * the window; they do not turn them off, so the word stays "Alerts on" and the times go in the title.
 * How many names are watched does not change the word: the setting is the same with none.
 */
export type AlertStatusWord = 'Briefs only' | 'Alerts off' | 'Not set' | 'Alerts on';

export interface AlertStatusFacts {
  /** frequency = briefings_only: the scheduled briefs arrive, no stock alerts. */
  briefsOnly: boolean;
  /** Muted with no end time. A running snooze is shown on its own, beside the word. */
  muted: boolean;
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
}

export function alertStatus(facts: AlertStatusFacts): AlertStatus {
  if (facts.briefsOnly) return { word: 'Briefs only', on: false, title: 'Briefs only, no stock alerts' };
  if (facts.muted || facts.stockAlertsOff) return { word: 'Alerts off', on: false, title: 'Alerts off' };
  if (!facts.modeChosen) return { word: 'Not set', on: false, title: 'Alerts not set' };
  const title = facts.quietHoursEnabled ? `Alerts on, quiet ${facts.quietStart} to ${facts.quietEnd}` : 'Alerts on';
  return { word: 'Alerts on', on: true, title };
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
    stockAlertsOff: (row?.alerts_enabled ?? defaults.instantAlerts) === false,
    modeChosen: ['live', 'quiet', 'custom', 'muted'].includes(row?.alert_mode ?? ''),
    quietHoursEnabled: row?.quiet_hours_enabled ?? defaults.quietHoursEnabled,
    quietStart: hhmm(row?.quiet_start, defaults.quietStart),
    quietEnd: hhmm(row?.quiet_end, defaults.quietEnd),
  };
}
