/**
 * "Needs a look" on Portfolio (portfolio-v3.html): short facts about the holdings, each with something to open. The
 * limits, results and tax dates are Home's own rows (`holdingRows`), so the two pages never say different things of
 * one holding. Portfolio adds a fall over a month, with the index beside it. It reports, and never says what to do.
 */
import type { CalendarDataset } from '@/lib/calendar-live';
import { formatWholeCurrency } from '@/lib/format';
import { holdingRows, largestFirst, rateDay, type NextInput, type NextRow } from '@/lib/next-rows';
import { dayOfWeekWords, signedPct } from '@/lib/portfolio-first-card';
import type { IndexSeries } from '@/lib/portfolio-frame';
import { holdingLines, indexLine, type ClosesBySymbol } from '@/lib/portfolio-lines';
import { convert, currencyOf, rateInWords, shareRateDay, sharesOfAll, uniqueNames, type FxRates } from '@/lib/portfolio-totals';
import { oneNameLimit } from '@/lib/size-limit';
import { buildNeedsYou, TWO_CURRENCIES } from '@/lib/today';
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

/** "CBA.AX is 38% of your portfolio", "Your largest holding by A$9,500": over the next largest. */
function largestWords(first: PortfolioHolding, next: PortfolioHolding, currency: string, fx: FxRates | null): { text: string; detail: string } {
  const worth = (holding: PortfolioHolding) => convert(holding.marketValue, currencyOf(holding), currency, fx) ?? holding.marketValue;
  const by = Math.round(worth(first) - worth(next));
  return {
    text: `${first.symbol} is ${Math.round(first.portfolioWeight)}% of your portfolio`,
    detail: by > 0 ? `Your largest holding by ${formatWholeCurrency(by, currency)}` : `One of your largest holdings, level with ${next.symbol}`,
  };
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
  reader: Pick<NextInput, 'place' | 'mode' | 'signals' | 'maxPositionPct' | 'riskComfort' | 'limitsUnread' | 'unavailable' | 'fx' | 'baseCurrency'>;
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
  // With no limit of the reader's own, the one size row is the largest holding, and this page says by how much.
  const ownLimit = oneNameLimit(reader.maxPositionPct).own;
  const fx = reader.fx ?? null;
  const largest = largestFirst(sharesOfAll(holdings, fx) ?? holdings);
  const sizedAt = rateDay({ holdings, fx });
  const sizedDay = shareRateDay(holdings, fx);
  /** What a difference between two holdings is said in: their own currency, or the total's where they have two. */
  const saidIn = sizedAt && reader.baseCurrency ? reader.baseCurrency : currencyOf(largest[0] ?? holdings[0]!);
  const sizeWords = () => {
    const words = largestWords(largest[0]!, largest[1]!, saidIn, fx);
    return { ...words, detail: `${words.detail}${sizedAt}` };
  };
  const shared = holdingRows(input)
    .map(({ key, text, detail, date }) => ({ key, date, ...(key.startsWith('size:') && !ownLimit ? sizeWords() : { text, detail }), kind: key.startsWith('loss:') ? ('down' as const) : ('look' as const), symbol: key.split(':')[1]! }));
  const losing = new Set(shared.filter((row) => row.key.startsWith('loss:')).map((row) => row.key.split(':')[1]));

  // What the limits left out, in Home's own sentence: a price, a share count or a currency that keeps a holding from
  // being checked. A limit may have been passed unseen.
  const { gaps } = buildNeedsYou({ ...input, watchlist: [], watchedSymbols: [] });
  // Two currencies and no rate: the size is the one thing not checked, so the rest is still said, beside that.
  const sizeUnchecked = gaps.includes(TWO_CURRENCIES);
  const limitsLeftOut = gaps.filter((gap) => gap !== TWO_CURRENCIES).join('. ');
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
        detail: [besideWords(currencyOf(lots[0]!), read.days, line.to, indices), `to ${dayOfWeekWords(line.to)}`].filter(Boolean).join(', ').replace(/^to /, 'To '),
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
    ...(rows.slice(0, LOOK_ROWS).some((row) => row.key.startsWith('month:')) ? ["The month's prices: Yahoo Finance."] : []),
    ...(more > 0 ? [`${more} more like ${more === 1 ? 'this' : 'these'}.`] : []),
    ...(unread ? [closes === null ? "The month's prices could not be read." : "Some of the month's prices could not be read."] : []),
    ...(reader.limitsUnread ? ['Your limits could not be read.'] : []),
    ...(limitsLeftOut ? [`${limitsLeftOut}.`] : []),
    ...(monthLeftOut.length ? [`The change over a month left out ${monthLeftOut.join(', ')}.`] : []),
    ...(calendar !== undefined && !calendarRead ? ['Results dates could not be read.'] : []),
  ];
  const all = !unread && !reader.limitsUnread && !limitsLeftOut && monthLeftOut.length === 0 && !reader.unavailable && (calendar === undefined || calendarRead);
  const quiet = rows.length === 0 && all;
  if (sizeUnchecked) notes.push(`${TWO_CURRENCIES}.`);
  else if (quiet && sizedDay) notes.push(`Size checked at ${rateInWords(sizedDay)}.`);
  return {
    rows: rows.slice(0, LOOK_ROWS),
    quiet: quiet ? `No holding is past ${sizeUnchecked ? 'the loss line' : 'a limit'}${calendarRead ? `, down ${MONTH_FALL_PCT}% over a month or reporting this week` : ` or down ${MONTH_FALL_PCT}% over a month`}.` : null,
    notes,
  };
}
