/** The S&P 500's own move on its latest day, said beside what moved your portfolio (portfolio-v3.html, frame 1e). Pure. */
import { localDayIso, sessionDayWords } from '@/lib/local-day';
import { latestMove } from '@/lib/portfolio-lines';
import type { IndexSeries } from '@/lib/portfolio-frame';

const INDEX = 'S&P 500';
export const INDEX_SOURCE = `${INDEX} daily closes: Yahoo Finance`;
const NEW_YORK = 'America/New_York';
/** New York's regular session ends at 4pm. A daily close dated today before then is the day so far. */
const CLOSE_MINUTES = 16 * 60;

export interface IndexDay {
  /** "The S&P 500 rose 0.3% on Thursday." Says so when no price was read, and never gives a 0 in its place. */
  line: string;
  /** Where the closes are from. Null when there was none to name a source for. */
  source: string | null;
}

function newYorkMinutes(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: NEW_YORK, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const of = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return of('hour') * 60 + of('minute');
}

/**
 * What is known of the holdings' day, after the index's. "last session" covers holdings on different days and a
 * holding with no day at all, so it claims only that each has its own.
 */
function holdingsDay(when: string): string {
  if (when === 'today') return "your holdings' moves are from today";
  return when.startsWith('on ') ? `your holdings' moves are from ${when.slice(3)}` : "each holding's move is from its own latest day";
}

/**
 * `holdingsWhen` is the day the card already gives its own figure: "today", "on Thursday" or "last session".
 * The index's day is read from its closes. Where the two differ, as for an Australian book, each day is named.
 *
 * One New York session has more than one name on the card. A quoted price is "on Wednesday" while the session is
 * still open, and a scanned price is "today" until a scan marks it final, minutes after the close. So the holdings
 * are on the index's day when they name its weekday, or when a US dollar card says "today" and the index's close
 * is dated today in New York. A card in another money that says "today" is another market's day, and is named.
 */
export function indexDay(series: IndexSeries | null | undefined, holdingsWhen: string, currency: string, now: Date = new Date()): IndexDay {
  const move = latestMove(series);
  if (!move || !Number.isFinite(move.changePct)) return { line: `No index price for the ${INDEX} just now.`, source: null };
  const datedToday = move.session === localDayIso(now, NEW_YORK);
  const soFar = datedToday && newYorkMinutes(now) < CLOSE_MINUTES;
  const named = `on ${sessionDayWords(move.session, now)}`;
  const when = soFar ? 'today' : named;
  const size = `${Math.abs(move.changePct).toFixed(1)}%`;
  const flat = size === '0.0%';
  const up = move.changePct > 0;
  const moved = soFar
    ? flat ? `The ${INDEX} is flat so far today` : `The ${INDEX} is ${up ? 'up' : 'down'} ${size} so far today`
    : flat ? `The ${INDEX} was flat ${when}` : `The ${INDEX} ${up ? 'rose' : 'fell'} ${size} ${when}`;
  const sameDay = holdingsWhen === named || (holdingsWhen === 'today' && currency === 'USD' && datedToday);
  return {
    line: sameDay ? `${moved}.` : `${moved}; ${holdingsDay(holdingsWhen)}.`,
    source: INDEX_SOURCE,
  };
}
