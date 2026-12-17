/**
 * How many names rose and fell is the read's own count, worked out by code (solo-read.ts: "43 closed
 * higher, 17 lower, 2 flat."). A sentence in an answer saying all, every, most or none of the names
 * rose or fell must agree with that count; when it does not, code puts the true sentence in its place.
 * The walk of 18 Dec on Solo: "saw all 62 scanned names move higher, with 43 up, 17 down and 2 flat".
 */
import { splitSentences } from '@/lib/ai/scan-basis';

/** Hyphens and minus signs that are not the plain hyphen: U+2010 hyphen, U+2011 non-breaking hyphen, U+2212 minus. */
const NOT_PLAIN = /[‐‑−]/g;

/** A plain hyphen for every hyphen-like sign, so "‑4.1%" reads, and is checked, as -4.1%. */
export function plainHyphens(text: string): string {
  return text.replace(NOT_PLAIN, '-');
}

export interface Breadth {
  up: number;
  down: number;
  flat: number;
}

/** The read's count from the grounding, or null when the model was given none. */
export function breadthIn(context: string): Breadth | null {
  const m = /\b(\d+) closed higher, (\d+) lower, (\d+) flat\b/.exec(context);
  return m ? { up: Number(m[1]), down: Number(m[2]), flat: Number(m[3]) } : null;
}

type Amount = 'all' | 'nearly-all' | 'most' | 'none';
type Side = 'up' | 'down';

const AMOUNT = String.raw`(all|every|each|nearly all|almost all|most|the majority|none|no)`;
const NOUN = String.raw`(?:names?|stocks?|tickers?|companies|shares)`;
const VERB_UP = String.raw`rose|rise|rising|risen|higher|up|gained|gains?|advanced|climbed|green`;
const VERB_DOWN = String.raw`fell|fall|falling|fallen|lower|down|declined|dropped|slipped|red`;
/**
 * The amount, up to a few words of what it counts ("of the 62 scanned"), the names, then the first
 * direction word before any clause break. A scope between them ("in AI infrastructure", "your")
 * makes it a claim about a group, which the read's total does not decide.
 */
const CLAIM = new RegExp(
  String.raw`\b${AMOUNT}\b(?:\s+of)?(?:\s+the)?(?:\s+(\d+))?((?:\s+[a-z-]+){0,2}?)\s+${NOUN}\b([^.;:,]{0,40}?)\b(${VERB_UP}|${VERB_DOWN})\b`,
  'i',
);
/** Words that leave the group as the whole read: "the scanned names", "all tracked stocks", "covered names", "listed here". */
const NEUTRAL = new Set(['scanned', 'tracked', 'covered', 'listed', 'here']);

/** True when every word between the amount and the noun is neutral; any other word ("four", "biggest", "semiconductor") names a smaller group. */
function neutralBefore(before: string): boolean {
  return before.split(/\s+/).filter(Boolean).every((word) => NEUTRAL.has(word.toLowerCase()));
}
const SCOPE = /\b(?:in|on|from|among|within|your|my|our|these|those|that|this)\b/i;

function amountOf(word: string): Amount {
  const w = word.toLowerCase();
  if (w === 'none' || w === 'no') return 'none';
  if (w === 'nearly all' || w === 'almost all') return 'nearly-all';
  if (w === 'most' || w === 'the majority') return 'most';
  return 'all';
}

/** True when the claim agrees with the count. "Nearly all" is nine in ten or more. */
function holds(amount: Amount, side: Side, b: Breadth): boolean {
  const total = b.up + b.down + b.flat;
  const count = side === 'up' ? b.up : b.down;
  if (amount === 'all') return count === total;
  if (amount === 'none') return count === 0;
  if (amount === 'nearly-all') return count >= 0.9 * total;
  return count > total / 2;
}

/** The claim a sentence makes about the whole read, or null when it makes none. */
function claimIn(sentence: string, total: number): { amount: Amount; side: Side } | null {
  const m = CLAIM.exec(sentence);
  if (!m) return null;
  const [, word, counted, before, between, verb] = m;
  if (SCOPE.test(before ?? '') || SCOPE.test(between ?? '')) return null;
  if (!neutralBefore(before ?? '')) return null;
  // "No name closed more than 15% higher" is a claim about a threshold, not about how many rose.
  if (/[\d%]|\b(?:more|less|over|under|than)\b/i.test(between ?? '')) return null;
  // "All 4 names" is a smaller group than the read; only a count equal to the read's is the whole read.
  if (counted && Number(counted) !== total) return null;
  return { amount: amountOf(word!), side: new RegExp(`^(?:${VERB_UP})$`, 'i').test(verb!) ? 'up' : 'down' };
}

/** The true sentence, in code's words. */
export function breadthSentence(b: Breadth): string {
  return `Of ${b.up + b.down + b.flat} scanned names, ${b.up} rose, ${b.down} fell and ${b.flat} ${b.flat === 1 ? 'was' : 'were'} flat.`;
}

/**
 * Each sentence whose claim about how many names rose or fell disagrees with the read's count is
 * replaced in place by the true sentence, said once. Without a count in the context nothing changes.
 */
export function checkBreadth(text: string, context: string): { text: string; corrected: number } {
  const b = breadthIn(context);
  if (!b) return { text, corrected: 0 };
  const total = b.up + b.down + b.flat;
  const wrong = splitSentences(text).filter((sentence) => {
    const claim = claimIn(sentence, total);
    return claim !== null && !holds(claim.amount, claim.side, b);
  });
  if (wrong.length === 0) return { text, corrected: 0 };
  const truth = breadthSentence(b);
  const out = wrong
    .reduce((rest, sentence, index) => rest.replace(sentence.trim(), index === 0 && !text.includes(truth) ? truth : ''), text)
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
  return { text: out, corrected: wrong.length };
}
