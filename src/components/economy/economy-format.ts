/**
 * Display formatting for economy indicators. Formatting only - meaning lives in the read
 * engine (src/lib/economy/read.ts) and is never recomputed here.
 */
import { gapPeriod, periodLabel } from '@/lib/economy/period';
import type { EconomyIndicator, EconomyVerdict } from '@/lib/economy/types';
import { localDayIso } from '@/lib/local-day';

/**
 * Signed, at one decimal - or two when the value is under 0.1, so a figure the read quotes as
 * "+0.05%" is not shown beside it as "+0.1%". Two true roundings of one number read as two numbers.
 */
const signed = (v: number, dp?: number) => {
  const places = dp ?? (v !== 0 && Math.abs(v) < 0.1 ? 2 : 1);
  const r = Number(v.toFixed(places));
  return `${r > 0 ? '+' : r < 0 ? '-' : ''}${Math.abs(v).toFixed(places)}`;
};

/** Rates quoted to two places, as the RBA quotes them. */
export const TWO_PLACES: ReadonlySet<string> = new Set(['cashRate', 'bondYield10', 'homeLoanRate']);

/** The figure a reader should see first: the change over a year when we have it, else the latest. */
export function primaryFigure(i: EconomyIndicator): string {
  if (i.provenance === 'unavailable' || !Number.isFinite(i.value)) return 'Not available';
  if (Number.isFinite(i.annual)) return `${signed(i.annual)}% over the year`;
  switch (i.unit) {
    case 'percentChange':
      return `${signed(i.value)}%`;
    case 'points':
      return `${signed(i.value)} pts`;
    case 'index':
      return i.value.toFixed(1);
    case 'usd':
      return `US$${i.value.toFixed(4)}`;
    case 'yearChange':
      return `${signed(i.value)}%`;
    default:
      // The cash rate is quoted to two places everywhere; the rest to one.
      return `${i.value.toFixed(TWO_PLACES.has(i.id) ? 2 : 1)}%`;
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "2026-12-13" as "13 Dec". */
export function dayMonth(iso: string) {
  const [, month, day] = iso.split('-').map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]}`;
}

/** Said after a kept figure's own period, one sentence each: when it was read, and a newer release that was due since. */
export function keptWords(i: EconomyIndicator): string[] {
  if (!i.kept) return [];
  const { readAt, newerDue, via } = i.kept;
  if (via) {
    // The RBA republishes a release the day after, and the ABS can itself be late: neither is a figure Lyra missed.
    return [
      `Kept: the ${i.agency} did not answer.`,
      `Read ${dayMonth(localDayIso(new Date(readAt)))}.`,
      `${i.agency}, through the RBA.`,
      ...(newerDue ? [`The ${i.agency}'s ${dayMonth(newerDue)} figure is not here yet.`] : []),
    ];
  }
  return [
    "Couldn't be refreshed.",
    `Last read ${dayMonth(localDayIso(new Date(readAt)))}.`,
    // The cash rate is a month's average with no release day held: what is held is the day the RBA decides.
    ...(newerDue ? [i.id === 'cashRate' ? `An RBA decision was due ${dayMonth(newerDue)}.` : `A newer figure was due ${dayMonth(newerDue)}.`] : []),
  ];
}

/** The link to where a figure was published: the agency's release, or the RBA's tables when it was read there. */
export function sourceLinkWords(i: EconomyIndicator): string {
  return i.kept?.via ? 'RBA tables' : `${i.agency} release`;
}

/** The quieter second line: when, and what it was before - or the quarter's own move. */
export function secondaryFigure(i: EconomyIndicator): string {
  if (i.provenance === 'unavailable' || !Number.isFinite(i.value)) return 'Could not be loaded just now';
  const when = periodLabel(i.period);
  // The RBA gives growth over the year where Lyra's own series is the quarter's, so its row says which it is.
  if (i.kept) return `${i.kept.via && i.unit === 'yearChange' ? `Year to the ${when.replace(/^the /, '')}` : when}. ${keptWords(i).join(' ')}`;
  if (Number.isFinite(i.annual)) return `${signed(i.value)}% in the ${when}`;
  if (i.unit === 'percentChange' || i.unit === 'points') return when;
  if (!Number.isFinite(i.previous)) return when;
  const dp = TWO_PLACES.has(i.id) ? 2 : 1;
  // Across a left-out period, the earlier figure is named by its own period.
  const gap = gapPeriod(i);
  return `${when} - was ${i.previous.toFixed(dp)}%${gap ? ` in ${periodLabel(gap)}` : ''}`;
}

export const VERDICT_LABEL: Record<EconomyVerdict, string> = {
  improving: 'Improving',
  mixed: 'Mixed',
  'under-pressure': 'Under pressure',
  unknown: 'Not enough data',
};

/**
 * Verdict tones. A verdict IS a judgement, so it may carry good/bad colour (unlike a raw
 * direction, which the macro strip keeps neutral). Soft coral for pressure, not amber: amber
 * is Lyra's "Sample" chip, and a live verdict must never be mistaken for sample data.
 */
export const VERDICT_TONE: Record<EconomyVerdict, string> = {
  improving: 'border-positive/40 bg-positive-tint text-positive',
  mixed: 'border-line-strong bg-panel text-ink-2',
  'under-pressure': 'border-negative-soft/40 bg-negative-soft/10 text-negative-soft',
  unknown: 'border-line text-ink-dim',
};

/** Short names for the four questions, for the at-a-glance chip row. */
export const QUESTION_SHORT: Record<string, string> = {
  growth: 'Growth',
  living: 'Living standards',
  jobs: 'Jobs',
  prices: 'Inflation and rates',
};
