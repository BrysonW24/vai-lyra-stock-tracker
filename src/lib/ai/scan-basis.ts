/**
 * What the chat is told about HOW FRESH its figures are and WHERE the reader is (board row 561).
 * Facts, not instructions the model can ignore: the scan's age and basis go into the grounding, the
 * sample market strip is left out of it entirely, and an output check removes a "real-time" claim
 * for data that is an hourly scan scored on daily bars.
 */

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
export function scanBasisLine(finishedAt: string | null | undefined, now: Date): string {
  const age = ageWords(finishedAt, now);
  return age
    ? `LAST SCAN: ${age}. Scores are worked out on daily bars; every price and score here is as of that scan - it is not real-time and not live.`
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

const REAL_TIME = /\b(real[- ]?time|up[- ]to[- ]the[- ]minute|live (?:market )?(?:data|prices?|quotes?|feeds?)|as it happens|streaming (?:data|prices?|quotes?)|actual market at the moment)\b/i;

export function claimsRealTime(text: string): boolean {
  return REAL_TIME.test(text);
}

/**
 * Lyra's data is an hourly scan, never real-time. A sentence that says otherwise is dropped and, when
 * anything was dropped, the true basis is said once at the end. Sentences that DENY it ("not real-time")
 * are kept.
 */
export function removeRealTimeClaims(text: string, truth: string): { text: string; removed: number } {
  const sentences = text.match(/[^.!?\n]+[.!?]*\s*|\n+/g) ?? [text];
  let removed = 0;
  const kept = sentences.filter((sentence) => {
    if (!REAL_TIME.test(sentence)) return true;
    if (/\b(not|isn't|aren't|never|no)\b[^.!?]{0,30}\b(real[- ]?time|live)\b/i.test(sentence)) return true;
    removed += 1;
    return false;
  });
  if (removed === 0) return { text, removed };
  return { text: `${kept.join('').trim()} ${truth}`.trim(), removed };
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
  return typeof value === 'string' && /^\/(?!\/)[A-Za-z0-9/_-]{0,60}$/.test(value) ? value : null;
}

export function screenLine(path: string | null): string {
  if (!path) return '';
  const ticker = /^\/tickers\/([A-Za-z0-9.-]{1,12})$/.exec(path);
  const label = ticker ? `the page for ${ticker[1]!.toUpperCase()}` : SCREENS.find(([re]) => re.test(path))?.[1];
  return label
    ? `SCREEN: the reader opened Ask Lyra from ${label}. "This screen" and "this page" mean that page - answer about what it shows, not about the market backdrop, unless they ask for the market. Explain any term like regime, VIX or RSI in a few plain words, and keep to short paragraphs.`
    : '';
}
