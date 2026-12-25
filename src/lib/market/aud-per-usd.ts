/**
 * What one US dollar was worth in Australian dollars, day by day since January 1999, from the European Central Bank's
 * reference rates. Safe in the browser; the read itself is aud-per-usd-read.ts, on the server.
 *
 * The bank publishes both dollars against the euro. The rate here is one divided by the other, so its terms ask for
 * two things wherever a figure uses it: the bank named as the source, and that Lyra worked the rate out. Use RATES_CREDIT.
 */
export const RATES_CREDIT = {
  name: 'European Central Bank',
  href: 'https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html',
  /** Said beside the name. */
  worked: 'Daily rates, worked out by Lyra from the euro rate of each dollar',
  /** The same, for a line with room for about 40 letters. Still shown beside the name. */
  workedShort: 'Worked out by Lyra from euro rates',
};

export interface DailyRates {
  /** The days the bank published, YYYY-MM-DD, oldest first. None at weekends or on its holidays. */
  dates: string[];
  /** Australian dollars for one US dollar, one for each date. */
  audPerUsd: number[];
  source: string;
  /** The Sydney day Lyra read them, YYYY-MM-DD. The newest rate's own day is the last of `dates`. */
  readOn: string;
}

/** The bank has never gone more than five days without a rate. Past this, the last one is too old to stand in. */
const MOST_DAYS_CARRIED = 7;

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** Where the last published day on or before `day` is, or -1. */
function placeOf(dates: readonly string[], day: string): number {
  let low = 0;
  let high = dates.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (dates[middle]! <= day) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

/**
 * The rate for a day (YYYY-MM-DD), with the day it was published: that day's own, or the last one before it.
 * Null before the first rate, and when the last one is over a week older than the day asked for.
 */
export function rateOn(rates: DailyRates, day: string): { audPerUsd: number; published: string } | null {
  const at = placeOf(rates.dates, day);
  if (at < 0) return null;
  const published = rates.dates[at]!;
  return daysBetween(published, day) <= MOST_DAYS_CARRIED ? { audPerUsd: rates.audPerUsd[at]!, published } : null;
}

/** Only the rates needed from `day` on, that day's own answer included: the whole history is 160 KB, too much to send a phone. */
export function ratesSince(rates: DailyRates, day: string): DailyRates {
  const from = Math.max(0, placeOf(rates.dates, day));
  return { ...rates, dates: rates.dates.slice(from), audPerUsd: rates.audPerUsd.slice(from) };
}
