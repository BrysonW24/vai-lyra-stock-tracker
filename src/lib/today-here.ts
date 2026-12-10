import { localDayIso } from '@/lib/local-day';
import { deviceTimezone } from '@/lib/timezone';

/**
 * "Today" for a reader, as YYYY-MM-DD - never the server's UTC day, which is a day behind in Sydney until
 * 10 or 11am. One rule, shared with #302's localDayIso: in a browser it is the device zone; on a server the
 * caller passes the reader's SAVED zone (savedZone() from local-day-server, or a stored profile zone);
 * with neither valid it is Australia/Sydney. This is a thin wrapper so code that only has "now" can ask
 * for the right day. Exchange dates and storage keys are not this: leave those as they are.
 */
export function todayHere(now: Date = new Date(), zone?: string | null): string {
  const device = typeof window === 'undefined' ? undefined : deviceTimezone();
  return localDayIso(now, zone ?? device);
}
