/**
 * What the chat is told about HOW FRESH its figures are and WHERE the reader is (board row 561).
 * Facts, not instructions the model can ignore: the scan's age and basis go into the grounding, the
 * sample market strip is left out of it entirely, and an output check removes a "real-time" claim
 * for data that is an hourly scan scored on daily bars.
 */

import { validTimezone } from '@/lib/timezone';

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** "28 minutes ago", "3 hours ago", "2 days ago"; null for a time that cannot be read or is in the future by more than a minute. */
export function ageWords(iso: string | null | undefined, now: Date): string | null {
  const ms = iso ? Date.parse(iso) : Number.NaN;
  if (!Number.isFinite(ms)) return null;
  const minutes = Math.round((now.getTime() - ms) / 60_000);
  if (minutes < -1) return null;
  if (minutes < 1) return 'under a minute ago';
  if (minutes < 90) return `${plural(minutes, 'minute')} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${plural(hours, 'hour')} ago`;
  return `${plural(Math.round(hours / 24), 'day')} ago`;
}

/** The scan's age and basis, as one grounding line. */
export function scanBasisLine(finishedAt: string | null | undefined, now: Date, timeZone?: string): string {
  const age = ageWords(finishedAt, now);
  const zone = validTimezone(timeZone);
  const at = age && finishedAt && zone
    ? new Intl.DateTimeFormat('en-AU', {
        timeZone: zone, year: 'numeric', month: 'short', day: 'numeric',
        hour: 'numeric', minute: '2-digit', hour12: true,
      }).format(new Date(finishedAt))
    : null;
  const date = at && zone
    ? ` Prices and scores were last read at ${at} (${zone}). When asked when those figures were read, use this timestamp.`
    : '';
  return age
    ? `LAST SCAN: ${age}.${date} Scores are worked out on daily bars; every price and score here is as of that scan - it is not real-time and not live.`
    : 'LAST SCAN: time not known. Scores are worked out on daily bars; every price and score here is as of the last scan - it is not real-time and not live. Never give a time for it.';
}

/** The sentence put in place of a removed real-time claim. */
export function scanBasisSentence(finishedAt: string | null | undefined, now: Date): string {
  const age = ageWords(finishedAt, now);
  return age
    ? `Lyra's figures are as of the last scan, ${age}, with scores worked out on daily bars - not real-time.`
    : "Lyra's figures are as of the last scan, with scores worked out on daily bars - not real-time.";
}

/** The market strip is sample data (no live capture): no figure from it reaches the model. */
export const SAMPLE_MACRO_LINE =
  'MACRO: the market strip on screen is SAMPLE data. There are no live market figures (no regime, VIX or index moves). If asked about the market, say the strip is sample data and that live market figures are not available here; do not quote any.';

/** The words that claim the data is live. "live" alone is NOT one ("live on TestFlight", "the decision is live at 2:30pm"). */
const REAL_TIME_TERM = String.raw`(?:real[- ]?time|up[- ]to[- ]the[- ]minute|as it happens|live (?:market )?(?:data|prices?|quotes?|feeds?|market)|stream(?:s|ing|ed)? (?:live )?(?:data|prices?|quotes?)|actual market at the moment)`;
/** A negation sitting DIRECTLY before the term (at most two filler words between): that is a denial, not a claim. */
const DENIAL = new RegExp(String.raw`(?:\bnot|n't|\bcannot|\bnever|\bwithout|\bnor|\bnothing|\bno)\s+(?:(?:be|see|show|have|offer|provide|use|give|get|quite|really|truly|yet|a|any|the|fully|currently|actually|real|true|treat|regard|you|should|is|are|was|it|this|that|here|as|to)\s+){0,3}${REAL_TIME_TERM}`, 'gi');
const CLAIM = new RegExp(REAL_TIME_TERM, 'i');

/** Does the sentence claim real-time data? A phrase that denies it is set aside first, so a sentence with both still counts. */
export function claimsRealTime(sentence: string): boolean {
  return CLAIM.test(sentence.replace(DENIAL, ' '));
}

/** Dotted initialisms ("U.S.", "p.m.", "e.g.") and common titles ("Dr.", "Mr.", "Inc."): a dot there is not a sentence end. */
const ABBREVIATION = /(?:^|\s)(?:(?:[A-Za-z]\.){2,}|(?:Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|Mt|vs|etc|Inc|Ltd|Co|Corp|No)\.)$/;

/**
 * Sentences end at . ! or ? followed by whitespace or the end - never at a decimal point ("410.50"),
 * and never after an abbreviation of one to three letters ("U.S.", "Dr.", "p.m.").
 */
export function splitSentences(text: string): string[] {
  const out: string[] = [];
  let buffer = '';
  for (const piece of text.match(/[\s\S]+?(?:[.!?]+(?=\s|$)|$)\s*/g) ?? []) {
    buffer += piece;
    if (ABBREVIATION.test(piece.trimEnd()) && !/\n/.test(piece)) continue;
    out.push(buffer);
    buffer = '';
  }
  if (buffer) out.push(buffer);
  return out.filter((x) => x.trim());
}

/** The plain answer when most of a reply was a false claim. */
export function scanBasisFallback(truth: string): string {
  return `I can only speak to the last scan. ${truth}`;
}

/**
 * Lyra's data is an hourly scan, never real-time. The first sentence that says otherwise is replaced IN
 * PLACE by the true-basis sentence; any further one is removed; if more than half the answer was touched
 * the plain fallback is returned instead of a patched answer. Denials ("not real-time") and ordinary
 * uses of "live" are untouched.
 */
export function removeRealTimeClaims(text: string, truth: string): { text: string; removed: number } {
  const sentences = splitSentences(text);
  const offending = sentences.map(claimsRealTime);
  const touched = offending.filter(Boolean).length;
  if (touched === 0) return { text, removed: 0 };
  if (touched * 2 > sentences.length) return { text: scanBasisFallback(truth), removed: touched };
  let placed = false;
  const out = sentences.flatMap((sentence, i) => {
    if (!offending[i]) return [sentence];
    if (placed) return [];
    placed = true;
    return [truth + (/\s$/.test(sentence) ? ' ' : '')];
  });
  return { text: out.join('').trim(), removed: touched };
}

const SCREENS: Array<[RegExp, string]> = [
  [/^\/$/, 'Today (the home screen)'],
  [/^\/trades$/, 'the Trade log'],
  [/^\/portfolio/, 'Portfolio'],
  [/^\/watchlist/, 'Watchlist'],
  [/^\/radar/, 'Radar'],
  [/^\/updates/, 'Updates'],
  [/^\/story/, 'Today in the market'],
  [/^\/calendar/, 'the Calendar'],
  [/^\/alerts/, 'Alerts'],
  [/^\/briefing/, 'the Briefing'],
  [/^\/charts/, 'Charts'],
  [/^\/calculators/, 'Calculators'],
  [/^\/education/, 'Education'],
];

/** A page path from the browser, checked: a plain app path or nothing. */
export function cleanScreen(value: unknown): string | null {
  return typeof value === 'string' && /^\/(?!\/)(?:tickers\/[A-Za-z0-9.-]{1,12}|[A-Za-z0-9/_-]{0,60})$/.test(value) ? value : null;
}

export function screenLine(path: string | null): string {
  if (!path) return '';
  const ticker = /^\/tickers\/([A-Za-z0-9.-]{1,12})$/.exec(path);
  const label = ticker ? `the page for ${ticker[1]!.toUpperCase()}` : SCREENS.find(([re]) => re.test(path))?.[1];
  const tradeLog = path === '/trades'
    ? ' The Trade log is the reader’s own record of buys and sells they logged through Lyra, newest first, with the trade date, symbol, share count, cash out, fill price, status and Undo. An empty log says no trades have been logged yet. It is for tracking and research, not brokerage. Explain "fill price" as the price recorded for each share and "cash out" as the cash change including any fee when those labels matter. Do not claim to see their entries unless trade history is present in the context.'
    : '';
  return label
    ? `SCREEN: the reader opened Ask Lyra from ${label}. "This screen" and "this page" mean that page - answer about what it shows, not about the market backdrop, unless they ask for the market.${tradeLog} If the reader is new, first explain this page in plain words and what they can do here. Explain any term you use, including regime, VIX or RSI, in a few plain words; avoid those market terms when the question is only about this page. Keep to short paragraphs.`
    : '';
}
