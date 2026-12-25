/**
 * "What could go wrong", said once before a pretend buy: one fact, and where it is from. The first of these
 * that is true is the one shown: results due before Lyra's first check, a loss last year, a sale by an insider,
 * and otherwise the biggest fall in the past year, whatever its size. No cutoff of Lyra's own decides it.
 *
 * A share whose prices were read and never closed lower, such as a new listing, has "No risk found in what Lyra
 * reads", said with how far back that goes. When the prices could not be read, the line says Lyra could not check,
 * which is a different thing.
 */
import { usdShort } from '@/components/tickers/what-is-new';
import { getInsiderFilings } from '@/lib/emerging-winner/insider-filings';
import type { DailyPriceSeries } from '@/lib/live-signals';
import { dayInWords } from '@/lib/local-day';
import { moneyNamed } from '@/lib/money-named';
import { readSecCompany } from '@/lib/sec/read';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export interface PaperRisk {
  fact: string;
  from: string;
}

export interface RiskFacts {
  /** The next results on or before `checkDay`, and who gave the date. */
  results: { day: string; source: string | null } | null;
  /** Today at the share's own exchange, not the day of its latest price: results from between the two are out. */
  today: string;
  /** The day of Lyra's first check. */
  checkDay: string | null;
  /** The latest annual accounts, in US dollars. */
  year: { netIncome: number; end: string } | null;
  /** The newest open-market sale by an insider. */
  sale: { usd: number; day: string } | null;
  /** Finished daily closes, oldest first. */
  prices: DailyPriceSeries | null;
}

/** Asked for longer than this, a source is left out, so the sheet is not held up by one that is slow. */
const SOURCE_LIMIT_MS = 4_000;
/** The series is a year of closes. One that starts this much later is told from its own first day. */
const YEAR_DAYS = 365;
const LATE_START_DAYS = 14;

/** "9 Oct" for a plain YYYY-MM-DD day, with the year when it is not `beside`'s. */
export function dayAndMonth(day: string, beside = day): string {
  const words = dayInWords(day).replace(/^\S+ /, '');
  return beside.slice(0, 4) === day.slice(0, 4) ? words : `${words} ${day.slice(0, 4)}`;
}

/** The largest fall from a close to a later one. Null when no close was below an earlier one, or there are too few. */
export function biggestFall(points: DailyPriceSeries['points']): { pct: number; top: DailyPriceSeries['points'][number]; bottom: DailyPriceSeries['points'][number] } | null {
  let top = points[0];
  let worst: ReturnType<typeof biggestFall> = null;
  for (const point of points) {
    if (!top || point.value > top.value) top = point;
    const pct = ((top.value - point.value) / top.value) * 100;
    if (pct > (worst?.pct ?? 0)) worst = { pct, top, bottom: point };
  }
  return worst;
}

/** "2025" for a year to 31 December, else "the year to 30 June 2025". */
const yearWords = (end: string) => (end.endsWith('-12-31') ? end.slice(0, 4) : `the year to ${dayAndMonth(end)} ${end.slice(0, 4)}`);

const MONTH = new Intl.DateTimeFormat('en-AU', { month: 'long', timeZone: 'UTC' });
/** "July to October", or "in July" when it began and ended in the same month. */
function monthsBetween(from: string, to: string): string {
  const [start, end] = [from, to].map((day) => MONTH.format(new Date(`${day}T00:00:00Z`)));
  if (from.slice(0, 7) === to.slice(0, 7)) return `in ${start}`;
  return start === end ? `${start} ${from.slice(0, 4)} to ${end} ${to.slice(0, 4)}` : `${start} to ${end}`;
}

function fallRisk(prices: DailyPriceSeries | null): PaperRisk | null {
  const points = prices?.points ?? [];
  if (!prices || points.length < 2) return null;
  const last = points[points.length - 1].date;
  const fall = biggestFall(points);
  if (!fall) return { fact: 'No risk found in what Lyra reads.', from: `It has not closed lower since ${dayAndMonth(points[0].date, last)}, but other risks can exist.` };
  const held = (Date.parse(last) - Date.parse(points[0].date)) / 86_400_000;
  const span = held < YEAR_DAYS - LATE_START_DAYS ? `since ${dayAndMonth(points[0].date, last)}` : 'in the past year';
  const pct = fall.pct < 9.95 ? fall.pct.toFixed(1) : String(Math.round(fall.pct));
  return {
    fact: `Its biggest fall ${span} was ${pct}%, ${monthsBetween(fall.top.date, fall.bottom.date)}.`,
    from: `${moneyNamed(fall.top.value, prices.currency)} on ${dayAndMonth(fall.top.date, last)} to ${moneyNamed(fall.bottom.value, prices.currency)} on ${dayAndMonth(fall.bottom.date, last)} (Yahoo).`,
  };
}

/** The one line, from what was read. Pure. */
export function riskLine({ results, today, checkDay, year, sale, prices }: RiskFacts): PaperRisk {
  // Only the day is known, not the hour, so on the day itself they may be out.
  if (results && results.day === today) return { fact: 'It reports results today.', from: `They may already be out${results.source ? ` (${results.source})` : ''}.` };
  if (results && checkDay && results.day <= checkDay) {
    return {
      fact: `Its next results are due ${dayInWords(results.day)}.`,
      from: `${results.day === checkDay ? 'The day of' : 'Before'} Lyra's first check on ${dayInWords(checkDay)}${results.source ? ` (${results.source})` : ''}.`,
    };
  }
  const loss = year && year.netIncome < 0 ? usdShort(-year.netIncome) : null;
  if (year && loss) return { fact: `It made a loss last year, ${loss}.`, from: `Annual report for ${yearWords(year.end)}, filed with the SEC.` };
  const sold = sale ? usdShort(sale.usd) : null;
  if (sale && sold) return { fact: `An insider sold ${sold} of its shares.`, from: `Sold on ${dayInWords(sale.day)}, filed with the SEC (Form 4).` };
  return (
    fallRisk(prices) ?? {
      fact: 'Lyra could not check what could go wrong.',
      from: 'Its past prices could not be read just now, which does not mean there is no risk.',
    }
  );
}

async function inTime<T>(read: Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([read.catch(() => null), new Promise<null>((done) => { timer = setTimeout(() => done(null), SOURCE_LIMIT_MS); })]);
  } finally {
    clearTimeout(timer);
  }
}

async function nextResults(symbol: string, from: string, to: string): Promise<RiskFacts['results']> {
  const db = await createSupabaseServerClient();
  if (!db) return null;
  const { data } = await db
    .from('company_events')
    .select('event_date, source_name')
    .eq('event_type', 'earnings')
    .eq('ticker', symbol)
    .gte('event_date', from)
    .lte('event_date', to)
    .order('event_date', { ascending: true })
    .limit(1);
  const row = (data as Array<{ event_date: string | null; source_name: string | null }> | null)?.[0];
  return row?.event_date ? { day: row.event_date.slice(0, 10), source: row.source_name } : null;
}

async function lastYear(symbol: string): Promise<RiskFacts['year']> {
  const row = await readSecCompany(symbol);
  return row?.state === 'ok' && row.figures.netIncome !== null ? { netIncome: row.figures.netIncome, end: row.figures.periodEnd } : null;
}

async function newestSale(symbol: string): Promise<RiskFacts['sale']> {
  const read = await getInsiderFilings(symbol);
  if (read.status !== 'available') return null;
  const sales = read.filings.flatMap((filing) =>
    filing.transactions.flatMap((trade) => (trade.side === 'sell' && trade.date && trade.value_usd > 0 ? [{ usd: trade.value_usd, day: trade.date.slice(0, 10) }] : [])),
  );
  return sales.reduce<RiskFacts['sale']>((newest, sale) => (!newest || sale.day > newest.day ? sale : newest), null);
}

/** Read the sources and choose the line. A source that fails or is slow is left out; it is never told as clear. */
export async function readPaperRisk(input: { symbol: string; today: string; checkDay: string | null; prices: DailyPriceSeries | null }): Promise<PaperRisk> {
  const { symbol, today, checkDay, prices } = input;
  const [results, year, sale] = await Promise.all([
    checkDay ? inTime(nextResults(symbol, today, checkDay)) : null,
    inTime(lastYear(symbol)),
    inTime(newestSale(symbol)),
  ]);
  return riskLine({ results, today, checkDay, year, sale, prices });
}
