import { dateWords } from '@/lib/date-words';
import { pageGuide, type PageReader } from './prompts/page-guide';
/**
 * What the chat is told about HOW FRESH its figures are and WHERE the reader is (board row 561).
 * Facts, not instructions the model can ignore: the scan's age and basis go into the grounding, the
 * sample market strip is left out of it entirely, and an output check removes a "real-time" claim
 * for data that is an hourly scan scored on daily bars.
 */

import { validTimezone } from '@/lib/timezone';
import { calendarNothingComing, calendarReadNote } from '@/lib/ai/calendar-facts';
import { CATALYSTS, CATALYSTS_CURATED_AS_OF, daysUntil, deriveCatalystRadar, type Catalyst } from '@/lib/catalysts';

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
  const words = age && finishedAt && zone ? dateWords(new Date(finishedAt), zone) : null;
  const at = words && `${words.day} ${words.month} ${words.year}, ${words.clock}`;
  const date = at && zone
    ? ` Prices and scores were last read at ${at} (${zone}). When asked when those figures were read, use this timestamp.`
    : '';
  return age
    ? `LAST SCAN: ${age}.${date} Scores are worked out on daily bars; every price and score here is as of that scan - it is not real-time and not live.`
    : 'LAST SCAN: time not known. Scores are worked out on daily bars; every price and score here is as of the last scan - it is not real-time and not live. Never give a time for it.';
}

/** The true-basis sentence for an age in words ("3 hours ago"), or without one. */
function basisSentence(age: string | null): string {
  return age
    ? `Lyra's figures are as of the last scan, ${age}, with scores worked out on daily bars - not real-time.`
    : "Lyra's figures are as of the last scan, with scores worked out on daily bars - not real-time.";
}

/** The sentence put in place of a removed real-time claim. */
export function scanBasisSentence(finishedAt: string | null | undefined, now: Date): string {
  return basisSentence(ageWords(finishedAt, now));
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

/**
 * A claim that figures are not real, said outright: "the scores are made up", "it's just a placeholder",
 * "these are sample figures", "the numbers aren't real". The words alone are not enough, because they
 * describe companies and news too: "chip names made up most of the rises", "sales made up 88% of
 * revenue", "the series is fictional". "not real-time" is a different claim (the one above), and
 * "made up of" / "a sample of" (or "made up mostly of", a word of proportion only) are never one. Curly and straight apostrophes both count.
 */
// "made up mostly of one-off gains" and "a sample largely of chip names" describe what something consists of. Only a
// word of proportion may sit before "of": "sample figures instead of real ones" and "placeholders for some of the
// numbers" are still claims that figures are not real.
const PROPORTION = String.raw`(?:(?:almost|nearly|very)\s+)?(?:mostly|largely|mainly|chiefly|partly|partially|entirely|wholly|primarily|predominantly|principally|solely|exclusively|almost)`;
const UNREAL = String.raw`(?:placeholders?|illustrations?|illustrative(?:ly)?|dummy|fictional|fabricated|made[- ]up|samples?)\b(?!(?:\s+${PROPORTION})?\s+of\b)`;
const COPULA = String.raw`(?:\b(?:is|are|was|were)|['\u2019](?:s|re))`;
const HEDGE = String.raw`(?:\s+(?:just|only|merely|all|simply|purely|largely|an?))*`;
/** "are made up", "'s just a placeholder", "is a sample", "aren't real", "is not real". */
const SAID_UNREAL = new RegExp(String.raw`${COPULA}${HEDGE}\s+${UNREAL}|${COPULA}(?:n['\u2019]t|\s+not)\s+real\b(?![- ]?time)|\b(?:is|are|was|were)n['\u2019]t\s+real\b(?![- ]?time)`, 'i');
const FIGURES = String.raw`(?:figures?|numbers?|data|scores?|prices?|values?|readings?|results?)`;
/** "made-up numbers", "sample data", "placeholder figures": the label is on the figures themselves. Not "fabricated data", which is news. */
const UNREAL_FIGURES = new RegExp(String.raw`\b(?:placeholder|illustrative|dummy|made[- ]up|sample)\s+${FIGURES}\b`, 'i');
/** "doesn't reflect the actual market", said of the figures. */
const NOT_ACTUAL = new RegExp(String.raw`\b(?:${FIGURES}|it|this|these|they)\s+(?:does|do)n['\u2019]t\s+(?:reflect|represent)\s+(?:today['\u2019]s\s+|the\s+)?(?:actual|real)\b`, 'i');
/** Who the claim is about: Lyra's figures, or "it" / "this" / "these" / "they" right before the verb. */
const ABOUT_FIGURES = new RegExp(String.raw`\b${FIGURES}\b|\blyra['\u2019]s\b|\b(?:it|this|these|that|those|they)(?:\s+(?:is|are|was|were)\b|['\u2019](?:s|re)\b)`, 'i');

/** Does the sentence say Lyra's figures are not real? */
function saysNotReal(sentence: string): boolean {
  if (UNREAL_FIGURES.test(sentence) || NOT_ACTUAL.test(sentence)) return true;
  return SAID_UNREAL.test(sentence) && ABOUT_FIGURES.test(sentence);
}

/** Labels that are true wherever they appear: demo, a tour and practice trades are marked as such on screen. */
const MARKED_ELSEWHERE = /\b(?:demo|tour|practice|paper[- ]trad\w*)\b/i;

/**
 * What the context itself says is a sample, as the words a sentence would use to name it. A sentence
 * that names one of these may call it a sample; any other sentence that calls figures not real is a
 * false claim about Lyra's data.
 */
function sampleSubjects(context: string): RegExp[] {
  const subjects: RegExp[] = [MARKED_ELSEWHERE];
  if (/market strip on screen is SAMPLE/i.test(context)) subjects.push(/\bstrip\b/i);
  if (/panels labelled Sample/i.test(context)) subjects.push(/\blabell?ed\b/i);
  if (/ignore sample HOLDINGS/.test(context)) subjects.push(/\b(?:holdings?|watchlist|cash)\b/i);
  return subjects;
}

/** The sentences that call Lyra's figures placeholder, illustrative, sample or made up, when the context does not. */
export function sampleClaimSentences(text: string, context: string): string[] {
  // A dataset that is all sample says so in its own words: there, calling it sample is the truth.
  if (/Every signal and price here is an illustrative SAMPLE/.test(context)) return [];
  const subjects = sampleSubjects(context);
  return splitSentences(text).filter((sentence) => saysNotReal(sentence) && !subjects.some((subject) => subject.test(sentence)));
}

/**
 * The output check beside the real-time one: an answer that calls Lyra's figures placeholder,
 * illustrative, sample or made up, when nothing it was given says so, becomes the plain fallback.
 * The age comes from the context's own LAST SCAN line, so the fallback says what the reader was told.
 */
export function removeSampleClaims(text: string, context: string): { text: string; removed: number } {
  const claims = sampleClaimSentences(text, context);
  if (claims.length === 0) return { text, removed: 0 };
  const age = /LAST SCAN: (.+? ago)\./.exec(context)?.[1] ?? null;
  return { text: scanBasisFallback(basisSentence(age)), removed: claims.length };
}

const SCREENS: Array<[RegExp, string]> = [
  [/^\/$/, 'Today (the home screen)'],
  [/^\/portfolio/, 'Portfolio'],
  [/^\/watchlist/, 'Watchlist'],
  [/^\/radar/, 'Radar'],
  [/^\/updates/, 'Updates'],
  [/^\/story/, 'Today in the market'],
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

export function screenLine(path: string | null, reader: PageReader = 'account'): string {
  if (!path) return '';
  const ticker = /^\/tickers\/([A-Za-z0-9.-]{1,12})$/.exec(path);
  const guide = pageGuide(path, reader);
  const label = guide?.[0] ?? (ticker ? `the page for ${ticker[1]!.toUpperCase()}` : SCREENS.find(([re]) => re.test(path))?.[1]);
  const facts = guide ? ` ${guide[1]} These are page features only. Never invent visible rows, settings, figures or actions taken.` : '';
  return label
    ? `SCREEN: the reader opened Ask Lyra from ${label}. "This screen" and "this page" mean that page - answer about what it shows, not about the market backdrop, unless they ask for the market.${facts} If the reader is new, first explain this page in plain words and what they can do here. Explain any term you use, including regime, VIX or RSI, in a few plain words. Avoid those market terms when the question is only about this page. Keep to short paragraphs.`
    : '';
}

/** "13 June 2026" for a YYYY-MM-DD day, read as that calendar day wherever the server runs. */
function dayWords(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${iso}T00:00:00Z`));
}

/**
 * The catalyst block of the chat's grounding. The list is kept by hand (catalysts.ts), so the model is
 * told its date and age, and every item carries its own date. When nothing on it is ahead, it says the
 * list has nothing dated ahead - the list was not updated - never that nothing is coming.
 */
export function catalystListLines(now: Date, catalysts: Catalyst[] = CATALYSTS, curatedAsOf: string = CATALYSTS_CURATED_AS_OF): string[] {
  const updated = dayWords(curatedAsOf);
  const daysAgo = Math.max(0, -daysUntil(curatedAsOf, now));
  const age = daysAgo === 0 ? 'today' : `${daysAgo} day${daysAgo === 1 ? '' : 's'} ago`;
  const notNothing = 'That means the list has not been updated since, not that nothing is coming: never say nothing is coming.';
  const items = deriveCatalystRadar(now, catalysts).slice(0, 5);
  if (items.length === 0) {
    return [
      `UPCOMING CATALYSTS: Lyra's hand-kept catalyst list (last updated ${updated}, ${age}) has nothing dated ahead.`,
      notNothing,
      'If asked what is coming up, say the list has nothing dated ahead and when it was last updated.',
    ];
  }
  const when = (days: number) => (days > 0 ? `in ${days} day${days === 1 ? '' : 's'}` : days === 0 ? 'today' : `passed ${-days} day${days === -1 ? '' : 's'} ago`);
  const ahead = items.some((item) => item.daysUntil >= 0);
  return [
    `UPCOMING CATALYSTS (Lyra's hand-kept catalyst list, last updated ${updated}, ${age} - not a live calendar, so it can miss or mis-date events; when you use it, say it is a hand-kept list last updated ${updated}):`,
    ...items.map((c) => `- ${c.title} on ${dayWords(c.date)} (${c.dateConfidence}, ${when(c.daysUntil)}; ${c.tier}, heat ${c.heat}) - ${c.why}`),
    ...(ahead ? [] : ['Nothing on the list is dated ahead.', notNothing]),
  ];
}

/** "there are no upcoming events", "nothing is coming up": what a hand-kept list can never show. */
const NOTHING_COMING = /\b(?:nothing(?:\s+(?:big|major|notable|significant|else))?\s+(?:is\s+)?(?:coming|ahead|scheduled|on the horizon|upcoming)|no\s+(?:upcoming|scheduled|known)\s+(?:catalysts?|events?)|(?:are|is)\s+no\s+(?:catalysts?|events?)\s+(?:coming|ahead|scheduled|upcoming))\b/i;

/** The same words with a "not" in front of them: "not a guarantee nothing is coming", "that does not mean there are no events ahead". */
const NOT_SAYING_SO = new RegExp(
  String.raw`\b(?:not|never|cannot|no|\w+n['\u2019]t)\s+(?:(?:a|an|any|necessarily|actually|by itself)\s+)*(?:guarantee|promise|proof|prove|sign|mean|show|say)(?:s|ing)?\s+(?:that\s+)?(?:there\s+(?:(?:is|are)\s+)?)?${NOTHING_COMING.source}`,
  'gi',
);
/** What a date does not show, as the end of its sentence: "it was last updated 13 June, not that nothing is on the horizon." */
const NOT_THAT = new RegExp(String.raw`,\s+not that\s+(?:there\s+(?:is|are)\s+)?${NOTHING_COMING.source}(?:\s+up)?\s*[.!?]*\s*$`, 'i');
const saysNothingComing = (sentence: string) => NOTHING_COMING.test(sentence.replace(NOT_SAYING_SO, ' ').replace(NOT_THAT, ' '));

/** The words that tie an answer to one item on the list: its leading name, and what kind of moment it is. */
const MOMENT: Record<Catalyst['category'], RegExp> = {
  ipo: /\b(?:ipo|listing|listed|lists|float)\b/i,
  earnings: /\b(?:earnings|results|reports?|quarter)\b/i,
  launch: /\b(?:launch|launches|event)\b/i,
  product: /\b(?:launch|launches|event|integration)\b/i,
  regulatory: /\b(?:ruling|decision|approval|regulat\w*)\b/i,
  macro: /\b(?:rate|rates|decision|meeting)\b/i,
  funding: /\b(?:funding|round|raise|raising)\b/i,
};

function usesItem(answer: string, item: Catalyst): boolean {
  const name = item.title.split(/[\s/(]/)[0]!;
  if (!new RegExp(String.raw`\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\b`, 'i').test(answer)) return false;
  return name.toUpperCase() === name || MOMENT[item.category].test(answer);
}

/**
 * The answer check for the hand-kept catalyst list. An answer that uses an item from it, without the
 * list's date, gets one line saying where it came from. A sentence saying nothing is coming is put
 * right: the list has nothing dated ahead, which only means it was not updated.
 */
export function datedCatalystAnswer(text: string, context: string, catalysts: Catalyst[] = CATALYSTS): { text: string; noted: boolean; corrected: boolean } {
  const updated = /hand-kept catalyst list[^\n]*?last updated (\d{1,2} [A-Z][a-z]+ \d{4})/.exec(context)?.[1];
  const listTruth = updated ? `Lyra's catalyst list is kept by hand and was last updated ${updated}, so it cannot show that nothing is coming.` : null;
  // The stored calendar, when the model was given it, decides first: a sentence it makes true is left alone.
  const fixes = splitSentences(text)
    .filter(saysNothingComing)
    .flatMap((sentence) => {
      const byCalendar = calendarNothingComing(sentence, context);
      const truth = byCalendar === undefined ? listTruth : byCalendar;
      return truth ? [{ sentence: sentence.trim(), truth }] : [];
    });
  const corrected = fixes.length > 0;
  // Put right in place, so the answer keeps its lines; each true sentence is said once.
  const said = new Set<string>();
  let out = fixes
    .reduce((rest, { sentence, truth }) => {
      const first = !said.has(truth);
      said.add(truth);
      return rest.replace(sentence, first ? truth : '');
    }, text)
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  // An answer from Lyra's calendar says when the calendar was read.
  out = calendarReadNote(out, context).text;
  if (!updated) return { text: out, noted: false, corrected };
  const listed = catalysts.filter((item) => context.includes(`- ${item.title} on `));
  const datedAlready = out.includes(updated) || /\bhand[- ]kept\b/i.test(out);
  const noted = !datedAlready && listed.some((item) => usesItem(out, item));
  if (noted) out = `${out}\n\nThose events come from a list Lyra keeps by hand, last updated ${updated}.`;
  return { text: out, noted, corrected };
}
