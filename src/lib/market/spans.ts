/**
 * New or lasting (kit-charts-lyra-draw-1-v3.html, 3): each name's move over a day, a week, a month and three months, from
 * its own daily closes. Pure, so each figure can be checked by hand.
 *
 * A week and a month start where Portfolio's own lines start them (`dayBefore`), so the two never disagree. A move that
 * cannot be measured is null, never 0.
 */
import { dayLabel } from '@/lib/local-day';
import { dayBefore, type ClosesBySymbol } from '@/lib/portfolio-lines';
import { formatMove, moveSide, type MoveSide } from '@/lib/updates/flat-band';

export const SPANS = [
  { id: '1D', words: '1 day' },
  { id: '1W', words: '1 week' },
  { id: '1M', words: '1 month' },
  { id: '3M', words: '3 months' },
] as const;
type SpanId = (typeof SPANS)[number]['id'];

/** A close this many days before the day it should stand for is not that day's price. Longer than any run of holidays. */
const TOO_OLD_DAYS = 10;
const DAY_MS = 86_400_000;
const daysApart = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;

export interface SpanRow {
  symbol: string;
  /** Percent, in the order of SPANS. All null when no recent daily price was read. */
  moves: Array<number | null>;
  /** The day of the last close the moves run to; null when there is none. */
  to: string | null;
  /** The last day was still trading as it was read. */
  open: boolean;
}

const startOf: Record<Exclude<SpanId, '1D'>, (end: string) => string> = {
  '1W': (end) => dayBefore(end, { days: 7 }),
  '1M': (end) => dayBefore(end, { months: 1 }),
  '3M': (end) => dayBefore(end, { months: 3 }),
};

/** A row for each name, in the order given. `today` is YYYY-MM-DD: a share that stopped trading has no move to today. */
export function spanRows(symbols: readonly string[], closes: ClosesBySymbol, today: string): SpanRow[] {
  return [...new Set(symbols)].map((symbol): SpanRow => {
    const series = closes[symbol];
    const last = (series?.closes.length ?? 0) - 1;
    const to = series?.dates[last];
    const price = series?.closes[last];
    if (!series || !to || !price || daysApart(to, today) > TOO_OLD_DAYS) return { symbol, moves: SPANS.map(() => null), to: null, open: false };
    const from = (place: number, wanted: string) => {
      const base = series.closes[place];
      return base && base > 0 && daysApart(series.dates[place]!, wanted) <= TOO_OLD_DAYS ? (price / base - 1) * 100 : null;
    };
    const moves = SPANS.map(({ id }) => {
      if (id === '1D') return from(last - 1, to);
      const start = startOf[id](to);
      return from(series.dates.filter((day) => day <= start).length - 1, start);
    });
    return { symbol, moves, to, open: series.lastDayFinished === false };
  });
}

/** "+3.0%", and from 10 up a whole number, "+24%", so four fit across a 320 wide phone. Null is a dash. */
export function spanFigure(move: number | null): string {
  if (move === null) return '-';
  const short = formatMove(move);
  return Math.abs(Number.parseFloat(short)) < 10 ? short : `${move > 0 ? '+' : '-'}${Math.round(Math.abs(move))}%`;
}

const sideOf = (row: SpanRow, id: SpanId): MoveSide | null => {
  const move = row.moves[SPANS.findIndex((span) => span.id === id)];
  return move == null ? null : moveSide(move);
};
const listed = (names: string[]) => {
  const shown = names.length > 3 ? names.slice(0, 2) : names;
  if (names.length > shown.length) return `${shown.join(', ')} and ${names.length - shown.length} more`;
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
};

/** What the grid shows, in plain sentences: how many moved one way throughout, and which have turned. Never what to do. */
export function spanWords(rows: readonly SpanRow[]): string[] {
  const whole = rows.filter((row) => row.moves.every((move) => move !== null));
  if (whole.length === 0) return [];
  const same = whole.filter((row) => ['up', 'down'].includes(sideOf(row, '1D')!) && new Set(row.moves.map((move) => moveSide(move!))).size === 1).length;
  const turned = (then: MoveSide, now: MoveSide) => whole.filter((row) => sideOf(row, '3M') === then && sideOf(row, '1M') === now).map(({ symbol }) => symbol);
  const [rose, fell] = [turned('down', 'up'), turned('up', 'down')];
  return [
    `${same} of ${whole.length} moved the same way over all four.`,
    ...(rose.length ? [`Down over 3 months but up over 1 month: ${listed(rose)}.`] : []),
    ...(fell.length ? [`Up over 3 months but down over 1 month: ${listed(fell)}.`] : []),
  ];
}

/** The day the moves run to, for the line over the grid. */
export function spanDay(rows: readonly SpanRow[]): string {
  const read = rows.filter((row) => row.to !== null);
  const days = new Set(read.map((row) => row.to));
  if (days.size !== 1) return `to each name's last ${read.some((row) => row.open) ? 'price' : 'close'}`;
  return `to ${dayLabel(read[0]!.to!)}${read.every((row) => row.open) ? ' so far' : read.some((row) => row.open) ? ', some still trading' : ''}`;
}
