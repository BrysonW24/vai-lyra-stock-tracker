import type { AlertMode, AlertPrefs } from '@/lib/alert-prefs';

/**
 * The Alerts control: On, Quiet hours, Muted. Notifications, the account menu and the header badge
 * read it from here, so they never disagree (Lyra-comms' ruling N1, 15 Dec 2026).
 *
 * It shows what is actually sent: Muted when muted; otherwise Quiet hours when quiet hours are on
 * (they hold alerts inside the window), else On. Nothing is written until the reader taps, so every
 * stored mode keeps sending exactly what it did:
 *   live and custom (custom always sent the same as live) show On or Quiet hours;
 *   quiet (only the important ones) shows On or Quiet hours too, and keeps its own switch;
 *   muted shows Muted; an account that never chose shows nothing chosen.
 * A running snooze is not Muted: it is shown beside the control, as before.
 */

export type AlertsChoice = 'on' | 'quiet-hours' | 'muted';

/** Each in the colour its old mode had: On is Live's green, Quiet hours Quiet's blue, Muted red. */
export const ALERTS_CHOICES: ReadonlyArray<{ value: AlertsChoice; label: string; dot: string; tone: string }> = [
  { value: 'on', label: 'On', dot: '#43d18b', tone: 'border-[#1d4f3a] bg-[#0d251b] text-[#43d18b]' },
  { value: 'quiet-hours', label: 'Quiet hours', dot: '#60a5fa', tone: 'border-[#2a4a7a] bg-[#0f1a2c] text-[#7fb0ff]' },
  { value: 'muted', label: 'Muted', dot: '#f0758a', tone: 'border-[#7a2630] bg-[#260f12] text-[#f0758a]' },
];

export function alertsChoiceEntry(choice: AlertsChoice) {
  return ALERTS_CHOICES.find((entry) => entry.value === choice) ?? ALERTS_CHOICES[0];
}

export function alertsChoiceLabel(choice: AlertsChoice): string {
  return alertsChoiceEntry(choice).label;
}

/** The only-the-important-ones switch: the stored Quiet mode, in the words its old button used. */
export const ONLY_IMPORTANT = {
  label: 'Only the important ones',
  line: 'Portfolio risk, strong signal setups, levels you set and scheduled summaries.',
} as const;

/** Muted comes first: a muted account is sent nothing, whether or not it ever chose. */
function choiceOf(chosen: boolean, muted: boolean, quietHoursEnabled: boolean): AlertsChoice | null {
  if (muted) return 'muted';
  if (!chosen) return null;
  return quietHoursEnabled ? 'quiet-hours' : 'on';
}

/** This device's copy: the account menu and the header badge. Null for an account that never chose. */
export function alertsChoice(prefs: Pick<AlertPrefs, 'mode' | 'modeChosen' | 'quietHoursEnabled'>): AlertsChoice | null {
  return choiceOf(prefs.modeChosen, prefs.mode === 'muted', prefs.quietHoursEnabled);
}

/** Whether this device's copy has the only-the-important-ones switch on. */
export function onlyImportant(prefs: Pick<AlertPrefs, 'mode' | 'modeChosen'>): boolean {
  return prefs.modeChosen && prefs.mode === 'quiet';
}

/**
 * What a tap in the account menu writes. On and Quiet hours unmute and turn quiet hours off or on;
 * neither touches the only-the-important-ones switch, so Quiet stays Quiet. Custom sent the same as
 * Live, so a tap writes Live for it. The patch never names a snooze, so a running one keeps running.
 */
export function alertsChoicePatch(choice: AlertsChoice, prefs: Pick<AlertPrefs, 'mode' | 'modeChosen'>): Partial<AlertPrefs> {
  if (choice === 'muted') return { mode: 'muted' };
  return { mode: onlyImportant(prefs) ? 'quiet' : 'live', quietHoursEnabled: choice === 'quiet-hours' };
}

/** The account's copy, as /api/notifications returns it: the Notifications page. */
export interface AccountAlerts {
  alertMode: AlertMode;
  perStockPings?: boolean;
  /** Counts a running snooze as well as Muted, as the dispatcher does. */
  muteAll: boolean;
  quietHoursEnabled: boolean;
}

/** The account's own test for a choice: single-stock alerts are on, or Muted was chosen. */
export function accountChose(account: Pick<AccountAlerts, 'alertMode' | 'perStockPings'>): boolean {
  return account.perStockPings === true || account.alertMode === 'muted';
}

/** Muted with no end time. A running snooze also sets muteAll, and it is not Muted. */
export function accountMuted(account: Pick<AccountAlerts, 'alertMode' | 'muteAll'>, snoozedUntil: string | null | undefined): boolean {
  return account.alertMode === 'muted' || (account.muteAll && !snoozedUntil);
}

export function accountAlertsChoice(account: AccountAlerts, snoozedUntil: string | null | undefined): AlertsChoice | null {
  return choiceOf(accountChose(account), accountMuted(account, snoozedUntil), account.quietHoursEnabled);
}

export type AccountAlertsPatch =
  | { alertMode: 'muted'; muteAll: true }
  | { alertMode: 'live' | 'quiet'; muteAll: false; quietHoursEnabled: boolean }
  | { alertMode: 'live' | 'quiet' };

/** The menu's tap in the account's words, for the Notifications page, which writes the account itself. */
export function accountAlertsPatch(choice: AlertsChoice, account: Pick<AccountAlerts, 'alertMode'>): AccountAlertsPatch {
  if (choice === 'muted') return { alertMode: 'muted', muteAll: true };
  return { alertMode: account.alertMode === 'quiet' ? 'quiet' : 'live', muteAll: false, quietHoursEnabled: choice === 'quiet-hours' };
}

/** The switch. It never unmutes and never touches quiet hours. */
export function onlyImportantPatch(on: boolean): AccountAlertsPatch {
  return { alertMode: on ? 'quiet' : 'live' };
}
