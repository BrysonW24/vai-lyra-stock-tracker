/**
 * What the schedule screen reads and writes. It owns no storage of its own:
 *   - morning and evening times and days are the `schedule` of the preference profile
 *     (this device, and /api/preferences for an account);
 *   - quiet hours are the alert preferences the router already enforces
 *     (this device, and /api/notifications for an account).
 * Anything that sends on this schedule must lay the quiet hours over it with `withQuietHours`.
 */
import { loadAlertPrefs, saveAlertPrefsOnDevice } from '@/lib/alert-prefs';
import { saveNotificationPreferences } from '@/lib/notifications/preferences';
import { deviceTimezone } from '@/lib/timezone';
import { loadDeviceProfile, saveDeviceProfile } from './device';
import { DEFAULT_SCHEDULE, STEP_MINUTES, inQuietHours, normaliseSchedule, type Schedule, type Slot } from './schedule';

export interface QuietHours {
  quietHoursEnabled: boolean;
  quietStart: string;
  quietEnd: string;
}

export interface ScheduleForm extends QuietHours {
  morning: string | null;
  evening: string | null;
  /** Sunday = 0. The morning's days and the evening's are chosen apart. */
  morningDays: number[];
  days: number[];
}

/** Every time a slot can be set to. */
export const SLOT_TIMES: readonly string[] = Array.from({ length: (24 * 60) / STEP_MINUTES }, (_, step) => {
  const minutes = step * STEP_MINUTES;
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
});

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/**
 * The short list a slot offers: the hours a morning or an evening read is wanted, not all 48 half hours.
 * A time saved earlier that is not on the list is kept as a choice, so opening the screen never changes it.
 */
export const SLOT_CHOICES: Record<Slot, readonly string[]> = {
  morning: ['06:00', '07:00', '08:00', '09:00', '10:00'],
  evening: ['17:00', '18:00', '19:00', '20:00', '21:00', '22:00'],
};

export function slotChoices(slot: Slot, current: string | null): string[] {
  const list = [...SLOT_CHOICES[slot]];
  if (current && !list.includes(current)) list.push(current);
  return list.sort((a, b) => minutesOf(a) - minutesOf(b));
}

/** Monday first, as the week is read. `id` is the schedule's Sunday = 0 number. */
export const WEEK: ReadonlyArray<{ id: number; short: string; long: string }> = [
  { id: 1, short: 'Mon', long: 'Monday' },
  { id: 2, short: 'Tue', long: 'Tuesday' },
  { id: 3, short: 'Wed', long: 'Wednesday' },
  { id: 4, short: 'Thu', long: 'Thursday' },
  { id: 5, short: 'Fri', long: 'Friday' },
  { id: 6, short: 'Sat', long: 'Saturday' },
  { id: 0, short: 'Sun', long: 'Sunday' },
];

/** The schedule with the reader's real quiet hours on it. Off = a zero-length window. */
export function withQuietHours(schedule: Schedule, quiet: QuietHours): Schedule {
  return normaliseSchedule({
    ...schedule,
    quietStart: quiet.quietHoursEnabled ? quiet.quietStart : '00:00',
    quietEnd: quiet.quietHoursEnabled ? quiet.quietEnd : '00:00',
  });
}

/** A saved "HH:MM" as a reader says it: "07:00" is "7:00am", "22:30" is "10:30pm". Anything else is left as it is. */
export function wallClock(time: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!match) return time;
  const hour = Number(match[1]);
  if (hour > 23) return time;
  return `${hour % 12 || 12}:${match[2]}${hour < 12 ? 'am' : 'pm'}`;
}

/** What to say under a slot whose time falls in quiet hours. */
export function slotNote(form: ScheduleForm, slot: Slot): string | null {
  const time = form[slot];
  if (!time) return null;
  const schedule = withQuietHours(DEFAULT_SCHEDULE, form);
  return inQuietHours(schedule, minutesOf(time)) ? `This is inside your quiet hours, so it waits until ${wallClock(form.quietEnd)}.` : null;
}

export type Home = 'account' | 'device';

export type LoadResult =
  /** A read failed. Nothing is shown, so a default is never saved over the reader's own choice. */
  | { status: 'unavailable' }
  | {
      status: 'ready';
      form: ScheduleForm;
      /** Where each half came from. */
      timesFrom: Home;
      quietFrom: Home;
      /** The zone the stored times are in, when it is known. */
      storedZone: string | null;
      /** An account deployment with no one signed in: nothing can be kept, so the screen is read-only. */
      signedOut: boolean;
      briefingsOnly?: boolean;
    };

type Fetch = typeof fetch;

interface Reply {
  status: number;
  body: Record<string, unknown> | null;
}

async function call(fetcher: Fetch, url: string, init?: RequestInit): Promise<Reply> {
  try {
    const response = await fetcher(url, { cache: 'no-store', ...init });
    return { status: response.status, body: (await response.json().catch(() => null)) as Record<string, unknown> | null };
  } catch {
    return { status: 0, body: null };
  }
}

/** No account behind this reader: demo mode, a signed-out visit, or no table to keep it in. */
const noAccount = (reply: Reply) => reply.status === 401 || reply.body?.demo === true || reply.body?.unavailable === true;
const succeeded = (reply: Reply) => reply.status === 200 && reply.body?.ok === true;

export async function loadScheduleSettings(accounts: boolean, fetcher: Fetch = fetch): Promise<LoadResult> {
  const device = loadDeviceProfile().schedule;
  const alerts = loadAlertPrefs();
  let schedule = device;
  let quiet: QuietHours = alerts;
  let timesFrom: Home = 'device';
  let quietFrom: Home = 'device';
  let storedZone: string | null = null;
  let signedOut = false;
  let briefingsOnly = false;

  if (accounts) {
    const [profile, notifications] = await Promise.all([call(fetcher, '/api/preferences'), call(fetcher, '/api/notifications')]);
    signedOut = notifications.status === 401;

    if (succeeded(notifications)) {
      const prefs = notifications.body!.preferences as QuietHours & { timezone?: string };
      briefingsOnly = notifications.body?.briefingsOnly === true;
      quiet = prefs;
      quietFrom = 'account';
      storedZone = prefs.timezone ?? null;
    } else if (!noAccount(notifications)) {
      return { status: 'unavailable' };
    }

    if (succeeded(profile)) {
      // No row yet: what this device holds is the only choice the reader has made.
      if (profile.body!.stored) {
        schedule = normaliseSchedule((profile.body!.profile as { schedule?: unknown }).schedule);
        timesFrom = 'account';
      }
    } else if (!noAccount(profile)) {
      return { status: 'unavailable' };
    }
  }

  return {
    status: 'ready',
    form: {
      morning: schedule.morning,
      evening: schedule.evening,
      morningDays: schedule.morningDays,
      days: schedule.days,
      quietHoursEnabled: quiet.quietHoursEnabled,
      quietStart: quiet.quietStart,
      quietEnd: quiet.quietEnd,
    },
    timesFrom,
    quietFrom,
    storedZone,
    signedOut,
    ...(briefingsOnly ? { briefingsOnly } : {}),
  };
}

export interface SaveResult {
  times: Home;
  quiet: Home;
  /** True when an account write was tried and did not land. */
  failed: boolean;
  deviceOk: boolean;
}

export async function saveScheduleSettings(form: ScheduleForm, accounts: boolean, fetcher: Fetch = fetch, quietOnly = false): Promise<SaveResult> {
  const timezone = quietOnly ? 'Australia/Sydney' : deviceTimezone() ?? DEFAULT_SCHEDULE.timezone;
  const quiet: QuietHours = {
    quietHoursEnabled: form.quietHoursEnabled,
    quietStart: form.quietStart,
    quietEnd: form.quietEnd,
  };
  const schedule = normaliseSchedule({ morning: form.morning, evening: form.evening, morningDays: form.morningDays, days: form.days, timezone });

  if (quietOnly && accounts) {
    const reply = await call(fetcher, '/api/notifications', {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ preferences: { ...quiet, timezone } }),
    });
    return { times: 'account', quiet: 'account', failed: !succeeded(reply), deviceOk: true };
  }
  saveDeviceProfile({ schedule });
  saveNotificationPreferences({ ...quiet, timezone });
  const deviceOk = saveAlertPrefsOnDevice(quiet) && loadDeviceProfile().schedule.timezone === schedule.timezone;

  const result: SaveResult = { times: 'device', quiet: 'device', failed: false, deviceOk };
  if (!accounts) return result;

  const json = (method: string, body: unknown): RequestInit => ({
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const [profile, notifications] = await Promise.all([
    call(fetcher, '/api/preferences', json('PUT', { schedule })),
    call(fetcher, '/api/notifications', json('PATCH', { preferences: { ...quiet, timezone } })),
  ]);
  if (succeeded(profile)) result.times = 'account';
  else if (!noAccount(profile)) result.failed = true;
  if (succeeded(notifications)) result.quiet = 'account';
  else if (!noAccount(notifications)) result.failed = true;
  return result;
}

/** One plain sentence about where a save landed. */
export function savedLine(result: SaveResult): string {
  if (result.failed) return 'Could not save everything to your account. Your choices are kept on this device - try again.';
  if (result.times === 'account' && result.quiet === 'account') return 'Saved to your account.';
  if (result.quiet === 'account') return 'Quiet hours saved to your account. Times and days are saved on this device only for now.';
  if (!result.deviceOk) return 'This browser would not keep your choices. Nothing was saved.';
  return 'Saved on this device only.';
}
