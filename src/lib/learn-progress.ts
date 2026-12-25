import { TRACKS, type Track } from '@/lib/lessons';

/**
 * Lesson progress (learn-progress.html), kept on this device only, for everyone: one versioned key
 * holding each finished lesson and the device-local day it was last finished. It is written only
 * when a lesson reaches its win card; opening a page writes nothing. Your progress clears it on its
 * own ("Clear my progress"); "Clear this device" in Account removes it with everything else (it starts
 * with lyra.), and the local copy carries it (account.ts LOCAL_COPY_KEYS).
 */
export const LEARN_PROGRESS_KEY = 'lyra.learn.progress';

export interface LearnProgress {
  v: 1;
  /** "track/n" to the device-local day ("2026-12-18") the lesson was last finished. */
  done: Record<string, string>;
}

const EMPTY: LearnProgress = { v: 1, done: {} };
const DAY = /^\d{4}-\d{2}-\d{2}$/;

export const lessonKey = (trackId: string, n: number) => `${trackId}/${n}`;

/** A day in this device's own time zone, as "2026-12-18". */
export function localDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The progress on this device. Anything unreadable or of another version reads as nothing done. */
export function loadLearnProgress(store: Storage | null = storage()): LearnProgress {
  try {
    const raw = store?.getItem(LEARN_PROGRESS_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as { v?: unknown; done?: unknown };
    if (parsed.v !== 1 || !parsed.done || typeof parsed.done !== 'object' || Array.isArray(parsed.done)) return EMPTY;
    const done = Object.fromEntries(
      Object.entries(parsed.done as Record<string, unknown>).filter((entry): entry is [string, string] => typeof entry[1] === 'string' && DAY.test(entry[1])),
    );
    return { v: 1, done };
  } catch {
    return EMPTY;
  }
}

/** Whether this device's progress is out of reach: its store is blocked, or what it holds is not readable. Nothing kept yet is not that. */
export function learnProgressUnread(store: Storage | null = storage()): boolean {
  if (!store) return true;
  try {
    const raw = store.getItem(LEARN_PROGRESS_KEY);
    if (raw) JSON.parse(raw);
    return false;
  } catch {
    return true;
  }
}

/** Mark a lesson finished today. The one write: called when a lesson reaches its win card. */
export function markLessonDone(trackId: string, n: number, now: Date = new Date(), store: Storage | null = storage()): LearnProgress {
  const progress = loadLearnProgress(store);
  const next: LearnProgress = { v: 1, done: { ...progress.done, [lessonKey(trackId, n)]: localDay(now) } };
  try {
    store?.setItem(LEARN_PROGRESS_KEY, JSON.stringify(next));
  } catch {
    /* a full or blocked store keeps the lesson unmarked; nothing else depends on it */
  }
  return next;
}

/** Said in this tab when progress is cleared, so a page reading it updates (other tabs hear `storage`). */
export const LEARN_PROGRESS_CHANGED = 'lyra:learn-progress-changed';

/** Forget every finished lesson on this device. Only this key: everything else on the device stays. */
export function clearLearnProgress(store: Storage | null = storage()): void {
  try {
    store?.removeItem(LEARN_PROGRESS_KEY);
  } catch {
    /* a blocked store has nothing to clear */
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(LEARN_PROGRESS_CHANGED));
}

/** How many of a track's written lessons are finished. */
export function doneInTrack(progress: LearnProgress, track: Track): number {
  return track.lessons.filter((_, index) => progress.done[lessonKey(track.id, index + 1)]).length;
}

/** How many written lessons are finished, across every track. */
export function lessonsLearned(progress: LearnProgress): number {
  return TRACKS.reduce((sum, track) => sum + doneInTrack(progress, track), 0);
}

/**
 * The lesson to offer next: the first unfinished one in the track finished most recently, else the
 * first unfinished one anywhere; the first lesson of the first track on a first visit. Null when
 * every written lesson is finished.
 */
export function nextLesson(progress: LearnProgress): { track: Track; n: number } | null {
  const latest = Object.entries(progress.done).sort((a, b) => b[1].localeCompare(a[1]))[0]?.[0].split('/')[0];
  const ordered = [...TRACKS].sort((a, b) => Number(b.id === latest) - Number(a.id === latest));
  for (const track of ordered) {
    const index = track.lessons.findIndex((_, i) => !progress.done[lessonKey(track.id, i + 1)]);
    if (index >= 0) return { track, n: index + 1 };
  }
  return null;
}

/** Monday to Sunday of the week holding `now`, in this device's time zone, and whether a lesson was finished each day. */
export function thisWeek(progress: LearnProgress, now: Date = new Date()): Array<{ day: string; date: string; learned: boolean }> {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  const finished = new Set(Object.values(progress.done));
  return ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((day, index) => {
    const date = localDay(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index));
    return { day, date, learned: finished.has(date) };
  });
}

/**
 * How many written lessons were done by the end of each day, from the day before the first one to today, or
 * null until lessons were finished on two different days. A lesson taken again counts from its latest day,
 * the only one kept. A day later than today (a clock put back) counts as today.
 */
export function lessonsOverTime(progress: LearnProgress, now: Date = new Date()): Array<{ date: string; learned: number }> | null {
  const today = localDay(now);
  const finished = TRACKS.flatMap((track) => track.lessons.map((_, index) => progress.done[lessonKey(track.id, index + 1)]))
    .filter((day): day is string => Boolean(day))
    .map((day) => (day > today ? today : day));
  if (new Set(finished).size < 2) return null;
  const [year, month, day] = finished.reduce((least, each) => (each < least ? each : least)).split('-').map(Number) as [number, number, number];
  const days: Array<{ date: string; learned: number }> = [];
  for (let step = -1; ; step += 1) {
    const date = localDay(new Date(year, month - 1, day + step));
    days.push({ date, learned: finished.filter((each) => each <= date).length });
    if (date >= today) return days;
  }
}
