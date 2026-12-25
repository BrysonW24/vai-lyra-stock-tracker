import { formatSessionDay } from '@/lib/format';
import type { CardFacts } from '@/lib/launcher-events';
import type { WatchReason } from '@/lib/watch-reasons';

/** One day's finished close, as the small line in a row of Ones to watch holds them. */
type Close = { day: string; close: number | null };

const percent = (value: number) => `${Math.abs(value) < 9.95 ? Math.abs(value).toFixed(1) : Math.round(Math.abs(value))}%`;

/** What could go wrong, from the closes the card already drew: how far it has run or fallen, in the words the goal message uses. */
function risk(closes: readonly Close[]): { fact: string; source: string } {
  const read = closes.filter((point): point is { day: string; close: number } => typeof point.close === 'number' && Number.isFinite(point.close) && point.close > 0);
  const [first, last] = [read[0], read[read.length - 1]];
  const days = first && last ? Math.round((Date.parse(last.day) - Date.parse(first.day)) / 86_400_000) : 0;
  if (!first || !last || days < 1) return { fact: 'Not checked', source: 'Its past closes were not read' };
  const moved = (last.close / first.close - 1) * 100;
  const source = `Yahoo Finance daily closes to ${formatSessionDay(last.day)}`;
  if (Math.abs(moved) < 0.05) return { fact: `Flat in ${days} days, which does not mean there is no risk`, source };
  return { fact: moved > 0 ? `Already up ${percent(moved)} in ${days} days` : `Down ${percent(moved)} in ${days} days, and it can keep falling`, source };
}

/**
 * Why a name is on Ones to watch, as the design review of 25 Dec 2026 draws the answer: a pulse, a row for each fact
 * with its source and date, and one for what could go wrong. Written by code from what the card shows, so no model
 * words a figure and the day's free answers are not spent on it. The list itself is the engine's: a strong setup.
 *
 * `scoredDay` is the exchange day the price facts are of. A fact from a filing or an award carries its own (`from`).
 */
export function watchFacts(symbol: string, reasons: readonly WatchReason[], scoredDay: string | null | undefined, closes: readonly Close[] = []): CardFacts | undefined {
  if (reasons.length === 0) return undefined;
  const day = formatSessionDay(scoredDay);
  const rows = reasons.map(({ short, long, from }) => (from ? { fact: short, source: from } : { fact: long, source: day ? `Yahoo Finance daily prices · ${day}` : "Lyra's scan, day not read" }));
  const wrong = risk(closes);
  const pulse = `Pulse: ${symbol} scans as a strong setup, with ${rows.length} ${rows.length === 1 ? 'fact' : 'facts'} on record`;
  return {
    pulse,
    rows,
    risk: wrong,
    asks: [...(reasons.some(({ from }) => from?.startsWith('Award record')) ? [`What is ${symbol}'s contract for?`] : []), `What could go wrong with ${symbol}?`],
    open: { label: `Open ${symbol}`, href: `/tickers/${symbol}` },
  };
}

/** The same answer as plain text: what a follow-up question sends, so the model knows what the reader was shown. */
export const factsAsText = ({ pulse, rows, risk: wrong }: CardFacts): string =>
  [pulse, ...rows.map(({ fact, source }) => `- ${fact} (${source})`), `- What could go wrong: ${wrong.fact} (${wrong.source})`].join('\n');
