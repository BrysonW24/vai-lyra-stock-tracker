/**
 * What a company's price asks of its business, set beside the other names Lyra scans.
 *
 * It answers "is that a lot?" with the group's own middle, not with a fair value: a fair value needs profit
 * forecasts, which are paid data, and Lyra does not guess one. A high multiple can simply mean faster growth
 * is expected, so the words say where the price sits and never that it is wrong. It never changes the score.
 */

import { dayLabel } from '@/lib/local-day';

export interface PriceRow {
  symbol: string;
  /** Price over the last 12 months of earnings per share. Zero or less: no profit. */
  pe: number | null;
  /** Market value over the last 12 months of sales. */
  priceToSales: number | null;
  /** The day these figures were stored, YYYY-MM-DD, and where they came from. Absent on rows kept from before either was read. */
  asOf?: string;
  source?: string;
}

export interface PriceContext {
  /** What the price is counted in: years of profit, or of sales when there is no profit. */
  measure: 'profit' | 'sales';
  value: number;
  /** The middle of the other names on the same measure. */
  middle: number;
  /** How many other names it was compared with. */
  others: number;
  /** Where it sits among them. */
  place: 'dearer' | 'middle' | 'cheaper';
  /** The oldest and newest day the others' figures were stored. Absent when the day of any of them was not kept. */
  othersAsOf?: { from: string; to: string };
  /** This name's own figures: the day they were stored and where they came from. */
  asOf?: string;
  source?: string;
}

/** Fewer than this and a middle says more about which names are missing. */
export const MIN_OTHERS = 20;
/** Dearer (or cheaper) than at least this share of the others before the words say so. */
const MOST = 0.7;

const usable = (value: number | null | undefined): value is number => typeof value === 'number' && Number.isFinite(value) && value > 0;

/** Null when the name has neither figure, or too few others do. */
export function priceContext(symbol: string, rows: readonly PriceRow[]): PriceContext | null {
  const own = rows.find((row) => row.symbol === symbol);
  if (!own) return null;
  // No profit figure at all is not a loss: sales stand in only when the figure says there was none.
  const measure = usable(own.pe) ? 'profit' : own.pe !== null && usable(own.priceToSales) ? 'sales' : null;
  if (!measure) return null;
  const read = (row: PriceRow) => (measure === 'profit' ? row.pe : row.priceToSales);
  const value = read(own)!;
  const compared = rows.filter((row) => row.symbol !== symbol && usable(read(row)));
  const others = compared.map(read).filter(usable).sort((a, b) => a - b);
  if (others.length < MIN_OTHERS) return null;
  const half = others.length / 2;
  const middle = others.length % 2 ? others[Math.floor(half)]! : (others[half - 1]! + others[half]!) / 2;
  const below = others.filter((other) => other < value).length / others.length;
  const above = others.filter((other) => other > value).length / others.length;
  const days = compared.flatMap((row) => row.asOf ?? []).sort();
  return {
    measure, value, middle, others: others.length, place: below >= MOST ? 'dearer' : above >= MOST ? 'cheaper' : 'middle',
    ...(days.length === compared.length ? { othersAsOf: { from: days[0]!, to: days.at(-1)! } } : {}),
    ...(own.asOf ? { asOf: own.asOf } : {}), ...(own.source ? { source: own.source } : {}),
  };
}

const times = (value: number) => (value >= 100 ? value.toFixed(0) : value.toFixed(1));

/** One sentence each, ready for a line of its own. */
export function priceLines({ measure, value, middle, others, place }: PriceContext): string[] {
  const kept = measure === 'profit' ? 'names that made a profit' : 'names';
  return [
    measure === 'profit' ? `The price is ${times(value)} times a year of its profit.` : `It made no profit over the last 12 months, and the price is ${times(value)} times a year of its sales.`,
    `The middle of ${others} other scanned ${kept} is ${times(middle)}.`,
    place === 'dearer' ? 'So it is dearer than most of them.' : place === 'cheaper' ? 'So it is cheaper than most of them.' : 'So it is near the middle.',
    place === 'cheaper' ? 'A low figure can mean trouble is expected, not a bargain.' : 'A high figure can mean fast growth is expected, not that the price is wrong.',
  ];
}

/** A stored source in the words the page uses: "Finnhub". */
export const sourceName = (source: string | null | undefined) => (source?.startsWith('Finnhub') ? 'Finnhub' : source);

/** The days the other names' figures were stored: "the other names stored Mon 14 Dec to Sat 19 Dec". */
export function othersFrom({ othersAsOf }: Pick<PriceContext, 'othersAsOf'>): string {
  if (!othersAsOf) return 'the other names as last stored';
  const { from, to } = othersAsOf;
  return `the other names stored ${dayLabel(from)}${from === to ? '' : ` to ${dayLabel(to)}`}`;
}

/** Where this name's own figures came from and the day they were stored: "Finnhub, stored Sat 19 Dec". Null when neither was kept. */
export function priceFrom({ source, asOf }: Pick<PriceContext, 'source' | 'asOf'>): string | null {
  const name = sourceName(source);
  const day = asOf && /^\d{4}-\d\d-\d\d$/.test(asOf) ? dayLabel(asOf) : null;
  if (name && day) return `${name}, stored ${day}`;
  return name ?? (day ? `Stored ${day}` : null);
}
