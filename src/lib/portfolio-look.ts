/**
 * "Needs a look" on Portfolio (portfolio-v3.html): short facts about the holdings, each with something to open. The
 * limits, results and tax dates are Home's own rows (`holdingRows`), so the two pages never say different things of
 * one holding. Portfolio adds a fall over a month, with the index beside it. It reports, and never says what to do.
 */
import type { CalendarDataset } from '@/lib/calendar-live';
import { formatWholeCurrency } from '@/lib/format';
import { holdingRows, type NextInput, type NextRow } from '@/lib/next-rows';
import { dayOfWeekWords, signedPct } from '@/lib/portfolio-first-card';
import type { IndexSeries } from '@/lib/portfolio-frame';
import { holdingLines, indexLine, type ClosesBySymbol } from '@/lib/portfolio-lines';
import { currencyOf, onePerName, uniqueNames } from '@/lib/portfolio-totals';
import { oneNameLimit } from '@/lib/size-limit';
import { buildNeedsYou } from '@/lib/today';
import type { PortfolioHolding } from '@/types/scanner';

/** A fall this large over a month, in percent, is worth a row. */
export const MONTH_FALL_PCT = 5;
/** The card is short; the rest are counted under it. */
export const LOOK_ROWS = 4;

const INDEX = { AUD: 'The ASX 200', USD: 'The S&P 500' } as const;

/** "The ASX 200 rose 1.0%": the holding's own market over the holding's own days. Null when it does not reach them. */
function besideWords(currency: string, days: string[], to: string, indices: Record<'USD' | 'AUD', IndexSeries | null> | null): string | null {
  if (currency !== 'AUD' && currency !== 'USD') return null;
  const series = indices?.[currency];
  if (!series || (series.dates.at(-1) ?? '') < to || (series.dates[0] ?? '9999') > days[0]!) return null;
  const line = indexLine(series, days);
  if (!line) return null;
  const pct = signedPct(line.changePct);
  return pct === '0.0%' ? `${INDEX[currency]} did not move` : `${INDEX[currency]} ${pct.startsWith('+') ? 'rose' : 'fell'} ${pct.slice(1)}`;
}

/** "Your largest holding by A$9,500": over the next largest. */
function largestWords(first: PortfolioHolding, next: PortfolioHolding): string {
  const by = Math.round(first.marketValue - next.marketValue);
  return by > 0 ? `Your largest holding by ${formatWholeCurrency(by, currencyOf(first))}` : `Level with ${next.symbol}, your two largest`;
}

/** What the card needs of the calendar: the results dates. One other date stands for "it was read" when it has none. */
export function lookCalendar(read: Pick<CalendarDataset, 'events' | 'source' | 'unavailable'> | null): NonNullable<LookInput['calendar']> {
  const results = read?.events.filter((event) => event.type === 'earnings') ?? [];
  return { events: results.length > 0 ? results : (read?.events.slice(0, 1) ?? []), calendarSource: read?.source ?? 'sample', calendarUnavailable: !read || Boolean(read.unavailable) };
}

export interface LookInput {
  holdings: PortfolioHolding[];
  /** At least a month of daily closes, or null when they were not read. */
  closes: ClosesBySymbol | null;
  indices: Record<'USD' | 'AUD', IndexSeries | null> | null;
  /** The calendar as it was read. Left out where the page has none: then nothing is said of results. */
  calendar?: Pick<NextInput, 'events' | 'calendarSource' | 'calendarUnavailable'>;
  /** The reader's settings and whose holdings these are, as Home passes them. */
  reader: Pick<NextInput, 'place' | 'mode' | 'signals' | 'maxPositionPct' | 'riskComfort' | 'limitsUnread' | 'unavailable'>;
  now?: Date;
}

export interface Look {
  /** `down` is the red dot: one of these fell hard. Every row opens its own holding. */
  rows: Array<Omit<NextRow, 'action' | 'kind'> & { kind: 'look' | 'down'; symbol: string }>;
  /** What the card says when it has no row, only when everything was read and every holding was checked. */
  quiet: string | null;
  notes: string[];
}

export function needsALook({ holdings, closes, indices, calendar, reader, now = new Date() }: LookInput): Look | null {
  const names = uniqueNames(holdings);
  if (names.length === 0) return null;
  const calendarRead = calendar !== undefined && calendar.calendarSource === 'live' && !calendar.calendarUnavailable && calendar.events.length > 0;
  const input = { events: [], calendarSource: 'sample' as const, ...calendar, ...reader, holdings, now };
  // Lyra's own size line is not a limit the reader chose, so it is never shown as one: only the largest holding is named, and by how much.
  const ownLimit = oneNameLimit(reader.maxPositionPct).own;
  const largest = onePerName(holdings).sort((a, b) => b.marketValue - a.marketValue);
  const shared = holdingRows(input)
    // One holding is the whole portfolio: its size says nothing.
    .filter((row) => !row.key.startsWith('size:') || (names.length > 1 && (ownLimit || row.key.split(':')[1] === largest[0]!.symbol)))
    .map(({ key, text, detail, date }) => ({ key, text, detail: key.startsWith('size:') && !ownLimit ? largestWords(largest[0]!, largest[1]!) : detail, date, kind: key.startsWith('loss:') ? ('down' as const) : ('look' as const), symbol: key.split(':')[1]! }));
  const losing = new Set(shared.filter((row) => row.key.startsWith('loss:')).map((row) => row.key.split(':')[1]));

  // What the limits left out, in Home's own sentence: a price, a share count or a currency that keeps a holding from
  // being checked. A limit may have been passed unseen.
  const limitsLeftOut = buildNeedsYou({ ...input, watchlist: [], watchedSymbols: [] }).note;
  let unread = closes === null;
  /** Prices were read, but the month's change could not be worked out for these. */
  const monthLeftOut: string[] = [];
  const falls = names.flatMap((symbol) => {
    const lots = holdings.filter((holding) => holding.symbol === symbol);
    const read = closes ? holdingLines(lots, closes, null, '1M') : null;
    const line = read?.lines[0];
    if (closes && !line) {
      const why = read?.leftOut[0]?.reason ?? 'closes';
      if (why === 'closes') unread = true;
      // Too new to have a month's change is an answer, not a gap.
      else if (why !== 'new') monthLeftOut.push(symbol);
    }
    // Bought inside the month, its line is not the month's. Past its loss line, it has a row already.
    if (!read || !line || line.late || line.changePct > -MONTH_FALL_PCT || losing.has(symbol)) return [];
    return [{
      by: line.changePct,
      row: {
        key: `month:${symbol}`,
        kind: 'down' as const,
        text: `${symbol} is down ${signedPct(line.changePct).slice(1)} over a month`,
        detail: besideWords(currencyOf(lots[0]!), read.days, line.to, indices) ?? `To ${dayOfWeekWords(line.to)}`,
        date: line.to,
        symbol,
      },
    }];
  }).sort((a, b) => a.by - b.by).map(({ row }) => row);

  // What has happened, then what is coming.
  const coming = shared.filter((row) => /^(results|tax):/.test(row.key));
  const rows = [...shared.filter((row) => !coming.includes(row)), ...falls, ...coming];
  const more = rows.length - LOOK_ROWS;
  const notes = [
    ...(more > 0 ? [`${more} more like ${more === 1 ? 'this' : 'these'}.`] : []),
    ...(unread ? [closes === null ? "The month's prices could not be read." : "Some of the month's prices could not be read."] : []),
    ...(reader.limitsUnread ? ['Your limits could not be read.'] : []),
    ...(limitsLeftOut ? [`${limitsLeftOut}.`] : []),
    ...(monthLeftOut.length ? [`The change over a month left out ${monthLeftOut.join(', ')}.`] : []),
    ...(calendar !== undefined && !calendarRead ? ['Results dates could not be read.'] : []),
  ];
  const all = !unread && !reader.limitsUnread && !limitsLeftOut && monthLeftOut.length === 0 && !reader.unavailable && (calendar === undefined || calendarRead);
  return {
    rows: rows.slice(0, LOOK_ROWS),
    quiet: rows.length === 0 && all ? `No holding is past a limit${calendarRead ? `, down ${MONTH_FALL_PCT}% over a month or reporting this week` : ` or down ${MONTH_FALL_PCT}% over a month`}.` : null,
    notes,
  };
}
