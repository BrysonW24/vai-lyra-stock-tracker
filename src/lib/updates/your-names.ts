/**
 * "Your names" on Updates (updates-one-read-b-v3.html): the reader's holdings and watched names, each
 * with its price and the day's move, the largest moves first. The figures are the scan's own, the same
 * ones Home and the stock page print; a name the scan does not price is counted and not listed.
 */
import { formatSignedPercent } from '@/lib/format';
import { dayOfMove, moveWithDay } from '@/lib/home-words';
import { priceText } from '@/lib/ticker-screen';
import { moveSide, type MoveSide } from '@/lib/updates/flat-band';
import type { DashboardData, SignalRow } from '@/types/scanner';

export interface NameQuote {
  company: string;
  /** The price as printed. */
  price: string;
  /** The day's move in percent; null when it was not read. */
  move: number | null;
  /** "+8.7% today", "-0.4% on Friday", or that the move was not read. */
  moveText: string;
}

export interface NameRow extends NameQuote {
  symbol: string;
  /** Held, or only watched. A name that is both is held. */
  held: boolean;
}

/** Rows drawn. The count beside the title is taken from these rows. */
export const NAMES_SHOWN = 5;

const upper = (symbol: string): string => symbol.trim().toUpperCase();

export function quoteOf(signal: SignalRow, mode: DashboardData['mode']): NameQuote {
  // A move that was not read is NaN (scanner.ts), never a placeholder 0.
  const read = typeof signal.priceChange1d === 'number' && Number.isFinite(signal.priceChange1d) ? signal.priceChange1d : null;
  // One name's move is printed only with the day it is from. With no day the row says so and stays uncoloured
  // and uncounted: "last session" would name a day nobody read.
  const placed = read === null ? null : moveWithDay(formatSignedPercent(read), dayOfMove(signal));
  return {
    company: signal.companyName === signal.symbol ? '' : signal.companyName,
    price: priceText(signal, mode),
    move: placed?.known ? read : null,
    moveText: placed ? placed.text : 'Move not read',
  };
}

/** A quote for each scanned name, or only for `only` when given. */
export function quotesFor(data: Pick<DashboardData, 'signals' | 'mode'>, only?: readonly string[]): Record<string, NameQuote> {
  const wanted = only ? new Set(only.map(upper)) : null;
  const quotes: Record<string, NameQuote> = {};
  for (const signal of data.signals) {
    const symbol = upper(signal.symbol);
    if (!wanted || wanted.has(symbol)) quotes[symbol] = quoteOf(signal, data.mode);
  }
  return quotes;
}

/** The rows to draw, and how many names the reader has in all. */
export function yourNames(held: readonly string[], watched: readonly string[], quotes: Record<string, NameQuote>): { rows: NameRow[]; total: number } {
  const holds = new Set(held.map(upper).filter(Boolean));
  const all = [...new Set([...holds, ...watched.map(upper).filter(Boolean)])];
  const size = (row: NameRow) => (row.move === null ? -1 : Math.abs(row.move));
  const rows = all
    .flatMap((symbol) => {
      const quote = quotes[symbol];
      return quote ? [{ symbol, held: holds.has(symbol), ...quote }] : [];
    })
    .sort((a, b) => size(b) - size(a) || a.symbol.localeCompare(b.symbol))
    .slice(0, NAMES_SHOWN);
  return { rows, total: all.length };
}

/** Up, down or flat by the session's own flat band, so a +0.02% move is not counted or coloured as a rise. A move not read is flat. */
export const sideOf = (move: number | null): MoveSide => (move === null ? 'flat' : moveSide(move));

/** "2 up · 1 down", counted from the rows drawn. */
export function namesCount(rows: readonly Pick<NameRow, 'move'>[]): string {
  const up = rows.filter((row) => sideOf(row.move) === 'up').length;
  const down = rows.filter((row) => sideOf(row.move) === 'down').length;
  return `${up} up · ${down} down`;
}
