/** The reader's calendar date. A zone that is missing or not real falls back to the latest date anywhere
 * (UTC+14), so nobody is refused for typing their own today; the database holds the same outer bound. */
export function readerToday(timezone?: string, now: Date = new Date()): string {
  try {
    if (timezone) return new Intl.DateTimeFormat('en-CA', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  } catch {
    /* not a real zone: use the outer bound */
  }
  return new Date(now.getTime() + 14 * 3_600_000).toISOString().slice(0, 10);
}
