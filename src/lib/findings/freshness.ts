import type { Freshness } from './types';

const DAY_MS = 86_400_000;
/** Up to a day old is fresh, up to a week is recent, and anything older is stale. */
const FRESH_DAYS = 1;
const RECENT_DAYS = 7;

/** How old a piece of evidence is, from its own time. No time, or one still ahead of the clock, is not a date to go by. */
export function evidenceFreshness(at: string | null | undefined, now: Date): Freshness {
  const time = at ? Date.parse(at) : Number.NaN;
  if (!Number.isFinite(time) || time > now.getTime()) return 'date not known';
  const days = (now.getTime() - time) / DAY_MS;
  if (days <= FRESH_DAYS) return 'fresh';
  return days <= RECENT_DAYS ? 'recent' : 'stale';
}
