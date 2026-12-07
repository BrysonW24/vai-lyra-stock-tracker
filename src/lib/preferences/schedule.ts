/**
 * When a person's updates go out - pure, no I/O. One scheduler asks this of every reader on every
 * firing: is a slot due for them right now? The choices are half-hour steps, because that is how
 * often the job that asks can be relied on to fire; a time is "from then", never "exactly then".
 */

export type Slot = 'morning' | 'evening';
export const SLOTS: readonly Slot[] = ['morning', 'evening'];

export const STEP_MINUTES = 30;
/** A slot that could not go within this long of its time is dropped, never sent stale. */
export const LATE_LIMIT_MINUTES = 180;

export interface Schedule {
  /** Local "HH:MM" on a half hour, or null when the person does not want that slot. */
  morning: string | null;
  evening: string | null;
  /** Days of the week for the morning slot, Sunday = 0, in the person's own zone. */
  morningDays: number[];
  /** Days of the week for the evening slot, counted the same way. */
  days: number[];
  timezone: string;
  quietStart: string;
  quietEnd: string;
}

export const DEFAULT_SCHEDULE: Schedule = {
  morning: '09:00',
  evening: '21:00',
  // Tuesday to Saturday: the Sydney mornings after a US session, so Saturday carries Friday's.
  morningDays: [2, 3, 4, 5, 6],
  days: [1, 2, 3, 4, 5],
  timezone: 'Australia/Sydney',
  quietStart: '22:00',
  quietEnd: '07:00',
};

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function minutesOf(time: string): number {
  const match = TIME_RE.exec(time)!;
  return Number(match[1]) * 60 + Number(match[2]);
}

function isZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone || zone.length > 64) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

const slotTime = (raw: unknown, fallback: string | null): string | null => {
  if (raw === null) return null;
  return typeof raw === 'string' && TIME_RE.test(raw) && minutesOf(raw) % STEP_MINUTES === 0 ? raw : fallback;
};
const clock = (raw: unknown, fallback: string): string => (typeof raw === 'string' && TIME_RE.test(raw) ? raw : fallback);

export function normaliseSchedule(raw: unknown): Schedule {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const daysOf = (value: unknown, fallback: number[]) =>
    Array.isArray(value)
      ? [...new Set(value.filter((day): day is number => Number.isInteger(day) && (day as number) >= 0 && (day as number) <= 6))].sort()
      : fallback;
  return {
    morning: slotTime(input.morning, DEFAULT_SCHEDULE.morning),
    evening: slotTime(input.evening, DEFAULT_SCHEDULE.evening),
    // A record without morning days never had them chosen, so it takes the default.
    morningDays: daysOf(input.morningDays, DEFAULT_SCHEDULE.morningDays),
    days: daysOf(input.days, DEFAULT_SCHEDULE.days),
    timezone: isZone(input.timezone) ? input.timezone : DEFAULT_SCHEDULE.timezone,
    quietStart: clock(input.quietStart, DEFAULT_SCHEDULE.quietStart),
    quietEnd: clock(input.quietEnd, DEFAULT_SCHEDULE.quietEnd),
  };
}

interface LocalNow {
  /** Days since 1970-01-01 of the local calendar date. */
  day: number;
  minutes: number;
}

function localNow(nowMs: number, timezone: string): LocalNow {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(nowMs))
      .map((part) => [part.type, part.value]),
  );
  return { day: Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)) / 86_400_000, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

export function inQuietHours(schedule: Schedule, minutes: number): boolean {
  const start = minutesOf(schedule.quietStart);
  const end = minutesOf(schedule.quietEnd);
  if (start === end) return false;
  return start < end ? minutes >= start && minutes < end : minutes >= start || minutes < end;
}

export function isQuietNow(schedule: Schedule, nowMs: number): boolean {
  return inQuietHours(schedule, localNow(nowMs, schedule.timezone).minutes);
}

export interface Due {
  slot: Slot;
  /** The local date the slot belongs to, YYYY-MM-DD - with the slot, what a send is claimed under. */
  date: string;
}

/**
 * The slots due at `nowMs`: its day is one of theirs, its time (or the end of quiet hours, when its
 * time falls inside them) has passed by no more than LATE_LIMIT_MINUTES, and it is not quiet now.
 * Whether the content is ready, and whether it already went, are the caller's questions.
 */
export function dueSlots(schedule: Schedule, nowMs: number): Due[] {
  const now = localNow(nowMs, schedule.timezone);
  if (inQuietHours(schedule, now.minutes)) return [];
  const due: Due[] = [];
  for (const slot of SLOTS) {
    const time = schedule[slot];
    if (!time) continue;
    // Yesterday's slot can still be waiting: one set inside quiet hours goes when they end.
    for (const day of [now.day - 1, now.day]) {
      if (!(slot === 'morning' ? schedule.morningDays : schedule.days).includes(new Date(day * 86_400_000).getUTCDay())) continue;
      let at = day * 1440 + minutesOf(time);
      if (inQuietHours(schedule, minutesOf(time))) {
        const end = minutesOf(schedule.quietEnd);
        at = (minutesOf(time) < end ? day : day + 1) * 1440 + end;
      }
      const late = now.day * 1440 + now.minutes - at;
      if (late >= 0 && late <= LATE_LIMIT_MINUTES) due.push({ slot, date: new Date(day * 86_400_000).toISOString().slice(0, 10) });
    }
  }
  return due;
}
