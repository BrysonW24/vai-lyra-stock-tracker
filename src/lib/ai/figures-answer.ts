/**
 * The answer Lyra gives when no model can: the engine's own figures, without commentary.
 *
 * The free pool of open models is a daily allowance, and it runs out. "Try again later" would
 * leave someone who asked about their book with nothing - but the answer to most questions is
 * mostly figures the engine has already computed, and those need no model. So when the pool cannot
 * answer, chat says so in one line and prints what the dashboard holds for the tickers the question
 * named (or for the reader's own book, or the day's brief when it named none).
 *
 * Three things it will not do:
 *   * PRINT A SAMPLE AS A FIGURE. The no-account screen keeps an authored sample row on display
 *     when a live recompute fails (`SignalRow.sample`). Those rows are never printed here, and the
 *     day's brief is only used when its market backdrop is live.
 *   * ANSWER A DIFFERENT QUESTION. Asked about a ticker the scan has no live figures for, it says
 *     so. It does not offer the reader's book, or anything else, in its place.
 *   * HAND OUT A SHORTLIST. With nothing specific to show it gives the count of setups by status -
 *     never "the highest scores right now", which reads like a list of picks.
 *
 * Everything here is composed by code from scanner rows: there is no model text to guard, and
 * nothing that is not already on the caller's own screen.
 */
import type { DashboardData, SignalRow } from '@/types/scanner';
import type { DailyBrief } from '@/lib/daily-brief';
import { askedNames } from '@/lib/ai/asked-names';
import { extractSymbols } from '@/lib/ai/question-signals';
import { formatSignedPercent, formatVolumeRatio } from '@/lib/format';
import { dayLabel } from '@/lib/local-day';
import { exchangeDayOf } from '@/lib/price-as-of';
import { changeText, isKnown, scoredAtWords, scoreText } from '@/lib/score-words';

const STATUS_WORDS: Record<string, string> = {
  strong_setup: 'strong setup',
  watchlist_setup: 'watchlist setup',
  weakening: 'weakening',
  invalidated: 'invalidated',
  no_signal: 'no signal',
};

/** The order the statuses are counted in - the engine's own, strongest first. */
const STATUS_ORDER: Array<[status: string, one: string, many: string]> = [
  ['strong_setup', 'strong setup', 'strong setups'],
  ['watchlist_setup', 'watchlist setup', 'watchlist setups'],
  ['weakening', 'weakening', 'weakening'],
  ['invalidated', 'invalidated', 'invalidated'],
  ['no_signal', 'with no signal', 'with no signal'],
];

const MAX_NAMES = 4;
const MAX_BRIEF_LINES = 4;

/**
 * Why there is no written answer. `used_up`: the day's free allowance is spent. `unavailable`: the
 * providers are busy, down or misconfigured - the reader is told the truth either way.
 */
export type FiguresReason = 'used_up' | 'unavailable' | 'not_configured';

export const FIGURES_ONLY_LEADS: Record<FiguresReason, string> = {
  not_configured: "A model is unavailable here. These figures come from Lyra’s scan.",
  used_up: "Lyra's free answers are used up for the moment, so here are the engine's own figures without commentary.",
  unavailable: "Lyra's free model could not answer just now, so here are the engine's own figures without commentary.",
};
export const FIGURES_ONLY_CLOSE = 'Ask again in a few minutes for a written answer.';
/** The last line once the whole day's count is known to be spent: minutes would not help. `backAt` is "11am Sydney time". */
export const figuresSpentClose = (backAt: string) => `Written answers come back at ${backAt}.`;

/** Capitals that are not a ticker, and words written large for weight. One the scan has is still found as a name. */
const SHORT_FORMS = new Set(
  ('ABS ADR AEDT AEST AGI AI API ASIC ASX ATH ATR AU AUD BOJ CAGR CEO CFO CGT CNY CPI CPU CTO DCF DIY EBIT ECB EMA EPS ESG ET ETF ETFS EU EUR EV FAQ FCF FED FOMC FX FY ' +
    'GBP GDP GPU HK IPO IPOS IT JPY LLM LLMS LSE MACD ML NAV NFP NYSE NZ NZD OK OPEC PCE PDF PE PPI RBA REIT REITS ROE ROI ROIC RSI SEC SMA SMSF SPX TLDR TV UK US USA USD VIX VWAP YTD ' +
    'ALL AM AND ANY BUT BUY DO HOLD HOW IF IN IS MY NEW NO NOT NOW OF ON OR PM SELL THE TO TODAY WHAT WHEN WHICH WHY YES').split(' '),
);

/** The tickers a question has in it as a reader writes them, a made-up one included: in capitals, or after a dollar sign. */
function tickersWritten(question: string): string[] {
  const found: string[] = [];
  for (const line of question.split('\n')) {
    // A line typed all in capitals says nothing about which word is a ticker.
    const shouted = !/[a-z]/.test(line) && (line.match(/[A-Z]+/g) ?? []).length > 2;
    for (const [, dollar, word] of line.matchAll(/(\$?)\b([A-Z]{2,5}(?:\.[A-Z]{1,3})?)\b/g)) {
      if (dollar || (!shouted && !SHORT_FORMS.has(word!))) found.push(word!);
    }
  }
  return found;
}

function signalLine(signal: SignalRow): string {
  const status = STATUS_WORDS[signal.status] ?? signal.status.replace(/_/g, ' ');
  // Two days, since a price can be newer than the bar its score was read from.
  const moved = exchangeDayOf(signal);
  const at = scoredAtWords(signal.scoredDay ?? signal.scoredThrough);
  // A row with no score has no day for one.
  const scored = !isKnown(signal.score) ? '' : at ? `, scored ${at[0]!.toLowerCase()}${at.slice(1)}` : ', the day of the score not known';
  return (
    `- ${signal.symbol}: ${isKnown(signal.score) ? `score ${scoreText(signal.score)} (${changeText(signal.scoreDelta, signal.score)})` : 'no score yet'}, ${status}, ` +
    `${isKnown(signal.priceChange1d) ? `${formatSignedPercent(signal.priceChange1d)} on ${moved ? dayLabel(moved) : 'a day not known'}` : "day's move not read"}, RSI ${Math.round(signal.rsi)}, volume ${formatVolumeRatio(signal.volumeRatio)}${scored}`
  );
}

/** "On the scan now: 61 names - 3 strong setups, 12 watchlist setups, 16 weakening, ..." */
function countsLine(signals: SignalRow[]): string {
  const parts: string[] = [];
  for (const [status, one, many] of STATUS_ORDER) {
    const count = signals.filter((signal) => signal.status === status).length;
    if (count > 0) parts.push(`${count} ${count === 1 ? one : many}`);
  }
  const names = `${signals.length} ${signals.length === 1 ? 'name' : 'names'}`;
  return parts.length > 0 ? `- On the scan now: ${names} - ${parts.join(', ')}.` : `- On the scan now: ${names}.`;
}

/**
 * The figures for a question. `ownSymbols` is the caller's book as the route knows it (the signed-in
 * portfolio, or the device-local holdings a no-account request carried) - used when the question
 * names no ticker of its own. `brief` is the day's brief, or null when its market backdrop is not
 * live: sample values are never printed as today's figures.
 */
export function figuresOnlyAnswer(
  question: string,
  data: DashboardData,
  brief: DailyBrief | null,
  ownSymbols: string[] = [],
  reason: FiguresReason = 'used_up',
  /** When written answers come back, only when the day's count is known to be spent. */
  backAt: string | null = null,
): string {
  const live = data.signals.filter((signal) => !signal.sample);
  const bySymbol = new Map(live.map((signal) => [signal.symbol.toUpperCase(), signal]));
  // By ticker, company or usual name, as Ask reads a question for a model. A name the scan does not have is still a
  // name: the reader's own book or the day's brief is never shown in its place.
  const scanned = askedNames(live.map((signal) => ({ symbol: signal.symbol, companyName: signal.companyName ?? signal.symbol })), question, null);
  // A share on another market is scanned as "BHP.AX" and typed as "BHP": that is one name, and the scan has it.
  const typedShort = new Set(scanned.map((symbol) => symbol.toUpperCase().split('.')[0]!));
  const written = [...extractSymbols(question), ...tickersWritten(question)].filter((word) => bySymbol.has(word) || !typedShort.has(word));
  const named = [...new Set([...written, ...scanned.map((symbol) => symbol.toUpperCase())])];
  const asked = named.filter((symbol) => bySymbol.has(symbol));
  const missing = named.filter((symbol) => !bySymbol.has(symbol)).slice(0, MAX_NAMES);
  // The reader's own book answers a question that named nothing - never one that named something else.
  const own = named.length === 0 ? [...new Set(ownSymbols.map((symbol) => symbol.toUpperCase()))].filter((symbol) => bySymbol.has(symbol)) : [];
  const wanted = (asked.length > 0 ? asked : own).slice(0, MAX_NAMES);

  const lines: string[] = [FIGURES_ONLY_LEADS[reason]];
  for (const symbol of wanted) lines.push(signalLine(bySymbol.get(symbol)!));
  if (missing.length > 0) {
    lines.push(`- ${missing.join(', ')}: no live figures on the scan right now, so there is nothing to show for ${missing.length === 1 ? 'it' : 'them'}.`);
  }
  if (wanted.length === 0 && missing.length === 0) {
    if (brief && brief.lines.length > 0) {
      lines.push(brief.headline);
      for (const line of brief.lines.slice(0, MAX_BRIEF_LINES)) lines.push(`- ${line.label}: ${line.text}`);
    } else if (live.length > 0) {
      lines.push(countsLine(live));
    } else {
      lines.push('- No live figures are available right now.');
    }
  }
  if (reason !== 'not_configured') lines.push(backAt ? figuresSpentClose(backAt) : FIGURES_ONLY_CLOSE);
  return lines.join('\n');
}
