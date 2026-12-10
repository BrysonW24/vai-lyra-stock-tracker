/**
 * "Today" for a reader, as YYYY-MM-DD, in a real time zone - never the server's UTC day, which is a day
 * behind in Sydney until 10 or 11am. In a browser it is the reader's own zone; on a server, where the
 * reader's zone is not known, it is Australia/Sydney (the zone of the people this runs for), never UTC.
 * A zone that is not real falls back to Sydney. Exchange dates and storage keys are NOT this: leave
 * those as they are.
 */
export const FALLBACK_ZONE = 'Australia/Sydney';

function zoneNow(): string {
  if (typeof window === 'undefined') return FALLBACK_ZONE;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || FALLBACK_ZONE;
  } catch {
    return FALLBACK_ZONE;
  }
}

export function todayHere(now: Date = new Date(), timeZone?: string): string {
  for (const zone of [timeZone ?? zoneNow(), FALLBACK_ZONE]) {
    try {
      return new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
    } catch {
      /* not a real zone: try the fallback */
    }
  }
  return now.toISOString().slice(0, 10);
}
