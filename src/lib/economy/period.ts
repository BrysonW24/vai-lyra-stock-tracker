/**
 * Period helpers. The ABS labels quarters "2026-Q2" and months "2026-09"; the RBA's monthly
 * rows become "2026-10". Comparing those as raw strings is wrong ("2026-Q2" sorts after
 * "2026-09" because 'Q' > '0'), so anything that compares periods across frequencies goes
 * through `periodEndMonth` first.
 */

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const QUARTER = /^(\d{4})-Q([1-4])$/;
const MONTH = /^(\d{4})-(\d{2})$/;
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** The last month a period covers, as "yyyy-mm". Unknown shapes pass through unchanged. */
export function periodEndMonth(period: string): string {
  const q = QUARTER.exec(period);
  if (q) return `${q[1]}-${String(Number(q[2]) * 3).padStart(2, '0')}`;
  return period;
}

/** "2026-Q2" -> "June quarter 2026"; "2026-09" -> "September 2026". The ABS's own phrasing. */
export function periodLabel(period: string): string {
  const q = QUARTER.exec(period);
  if (q) return `${MONTHS[Number(q[2]) * 3 - 1]} quarter ${q[1]}`;
  const d = DAY.exec(period);
  if (d) {
    const month = MONTHS[Number(d[2]) - 1];
    if (month) return `${Number(d[3])} ${month.slice(0, 3)} ${d[1]}`;
  }
  const m = MONTH.exec(period);
  if (m) {
    const month = MONTHS[Number(m[2]) - 1];
    if (month) return `${month} ${m[1]}`;
  }
  return period;
}

/** The same period a year earlier: "2026-Q2" -> "2025-Q2", "2026-09" -> "2025-09". */
export function yearEarlier(period: string): string | null {
  const q = QUARTER.exec(period);
  if (q) return `${Number(q[1]) - 1}-Q${q[2]}`;
  const m = MONTH.exec(period);
  if (m) return `${Number(m[1]) - 1}-${m[2]}`;
  return null;
}

/** The latest of a set of periods of ANY frequency, compared by the month each one ends. */
export function latestPeriod(periods: string[]): string {
  let best = '';
  for (const p of periods) {
    if (!p) continue;
    if (!best || periodEndMonth(p) > periodEndMonth(best)) best = p;
  }
  return best;
}

/**
 * How many of its own steps separate two periods: 1 for a quarter and the next quarter, or a month
 * and the next month. null when the two are not both quarters or both months (a daily row has no
 * fixed step, so nothing is claimed about it).
 */
export function periodsApart(earlier: string, later: string): number | null {
  const count = (period: string): [kind: 'Q' | 'M', n: number] | null => {
    const q = QUARTER.exec(period);
    if (q) return ['Q', Number(q[1]) * 4 + Number(q[2])];
    const m = MONTH.exec(period);
    return m ? ['M', Number(m[1]) * 12 + Number(m[2])] : null;
  };
  const a = count(earlier);
  const b = count(later);
  return a && b && a[0] === b[0] ? b[1] - a[1] : null;
}

/** A figure with its recent run, as an indicator carries it. */
type Dated = { period: string; history: { period: string; value: number }[] };

/** The period of the reading before the latest, from the figure's own run; empty when it has none. */
export function earlierPeriod(i: Dated): string {
  const { history } = i;
  return history.length > 1 && history[history.length - 1].period === i.period ? history[history.length - 2].period : '';
}

/**
 * The earlier reading's period when it is NOT the period just before the latest (the agency left a
 * period out, so "previous" is older than it looks); empty when the two are neighbours or it cannot
 * be told. Words that compare the two name this period so the comparison stays true across the gap.
 */
export function gapPeriod(i: Dated): string {
  const earlier = earlierPeriod(i);
  const apart = earlier ? periodsApart(earlier, i.period) : null;
  return apart !== null && apart !== 1 ? earlier : '';
}
