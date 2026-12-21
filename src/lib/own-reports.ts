import { dayMarketOf, marketDays, type CalendarEvent } from '@/lib/calendar';

/**
 * The reader's names with a results date today, each once, in the order the names were given. Today is
 * the day on the name's own market: New York for a US name, Sydney for an ASX one. Only a results date
 * counts: a listing or a conference is not one.
 */
export function reportsToday(now: Date, events: readonly CalendarEvent[], names: readonly string[]): string[] {
  const days = marketDays(now);
  const reporting = new Set(
    events.flatMap((event) => {
      const market = event.type === 'earnings' ? dayMarketOf(event) : null;
      return market && event.ticker && event.date === days[market] ? [event.ticker] : [];
    }),
  );
  return [...new Set(names)].filter((name) => reporting.has(name));
}
