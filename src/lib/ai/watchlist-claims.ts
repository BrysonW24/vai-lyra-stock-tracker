/**
 * The watchlist the model was shown, and a check on what it says about it (board row 511, V9-S060).
 * With an empty watchlist the scan's own names (the top signals) were being told back as "the only
 * watchlist entry". The grounding now says plainly when the list is empty, and any sentence that puts
 * a name on the watchlist that is not in the list the model was shown is replaced by the truth.
 */

/** The symbols under the WATCHLIST header of the grounding. Empty when it says none, or when there is no header. */
export function watchlistFromGrounding(system: string): { present: boolean; symbols: Set<string> } {
  const lines = system.split('\n');
  const symbols = new Set<string>();
  let present = false;
  for (let i = 0; i < lines.length; i++) {
    const header = /^WATCHLIST(?: \(device-local\))?:(.*)$/.exec(lines[i].trim());
    if (!header) continue;
    present = true;
    // The last block is authoritative. Solo appends the reader's device list after sample data.
    symbols.clear();
    for (let j = i + 1; j < lines.length; j++) {
      const item = /^- ([A-Z0-9.\-^=]{1,12})[:,]/.exec(lines[j].trim());
      if (!item) break;
      symbols.add(item[1].toUpperCase());
    }
  }
  return { present, symbols };
}

/** Every ticker the grounding names on a "- SYM:" line (holdings, watchlist, top signals): the names a reply could mislabel. */
function namedInGrounding(system: string): Set<string> {
  const out = new Set<string>();
  for (const m of system.matchAll(/^- ([A-Z][A-Z0-9.\-]{0,9}):/gm)) out.add(m[1]);
  return out;
}

const NEGATION = /\b(?:not|n't|no|none|nothing|empty|without|isn't|aren't)\b/i;
/**
 * An offer still to be taken up, not a claim that the name is there: "I can add HRWU to your watchlist",
 * "Sign in to add it to your watchlist", "HRWU can be added to your watchlist". Only these shapes, with
 * nothing but the name between the verb and the list, so "I was able to add ADBE to your watchlist" and
 * "As you asked me to add it, ADBE is on your watchlist" are still read as the claims they are.
 */
const LIST = String.raw`(?:to|on|onto) (?:your|the) watch ?list`;
const NAME = String.raw`(?:(?!\b(?:is|are|was|were|has|have|and|now|already)\b)[^,;:.!?]|\.(?=[A-Z])){1,40}?`;
const OFFER = new RegExp([
  String.raw`\b(?:(?:I|you|we) (?:can|could)(?: also)?(?: offer to)?|(?:would|do) you (?:like|want) me to|want me to|(?:sign in|confirm|tap confirm|use the card)(?: below| on the card)? to) (?:add|put|save) ${NAME} ${LIST}\b`,
  String.raw`\b(?:I (?:can|could)(?: also)?|(?:would|do) you (?:like|want) me to) propose adding ${NAME} ${LIST}\b`,
  // A promise is an offer only when it waits on the reader.
  String.raw`\b(?:I['\u2019]ll|I will) (?:add|put|save) ${NAME} ${LIST}\b(?= (?:once|when|after|if) you\b)`,
  String.raw`\bcan be (?:added|saved|put) ${LIST}\b`,
].join('|'), 'gi');
/** What the reader has yet to do ("once you have signed in"): its "have" is not Lyra saying it is done. */
const WAITS = /\b(?:once|when|after|if|until) you\b[^,;]*/gi;
/** Words beside an offer that say it has been taken up: "You want me to add ADBE to your watchlist, so I did." */
const HAPPENED = /\b(?:did|done|added|saved|put|placed|completed?|already (?:there|on|in|have))\b|\b(?:have|has|had)(?= (?:been|now|already)\b|\s*(?:[,;:.!?]|$))|\bit(?:['\u2019]s| is)(?: now)? (?:there|on|in)\b/i;

/** The sentence with a real offer taken out. An offer whose other words say it happened stays in, as a claim to check. */
function withoutOffer(sentence: string): string {
  const rest = sentence.replace(OFFER, ' ');
  return rest !== sentence && HAPPENED.test(rest.replace(WAITS, ' ')) ? sentence : rest;
}

/**
 * Replace each sentence that puts a name on the watchlist when it is not there. Returns the text and the names found.
 * The scan's own status "watchlist setup" is not a claim about the reader's list and is left alone, and
 * neither is an offer to add a name: replacing it left "Your watchlist is empty." above the confirm card.
 */
export function guardWatchlistClaims(text: string, system: string): { text: string; wrong: string[] } {
  const { present, symbols } = watchlistFromGrounding(system);
  if (!present) return { text, wrong: [] };
  const known = namedInGrounding(system);
  const withheld = /SOLO DEVICE DATA:.*NOT shared/.test(system);
  if (withheld) symbols.clear();
  const wrong: string[] = [];
  let replaced = false;
  const pieces = text.match(/(?:[A-Z]{1,5}\.[A-Z]{1,2}|[^.!?\n])+[.!?]*|\n+/g) ?? [text];
  const out = pieces.map((sentence) => {
    const claim = withoutOffer(sentence.replace(/watchlist[- _]setups?/gi, ' '));
    if (!/watch ?list/i.test(claim) || NEGATION.test(claim)) return sentence;
    const named = [...claim.matchAll(/(?<![A-Z0-9.])([A-Z][A-Z0-9]{0,4}(?:\.[A-Z]{1,2})?)(?![A-Z0-9.])/g)]
      .map((m) => m[1])
      .filter((s) => (known.has(s) || (/^[A-Z]{2,5}(?:\.[A-Z]{1,2})?$/.test(s) && !['THE', 'ONLY', 'YOUR', 'RSI', 'USD', 'AUD'].includes(s))) && !symbols.has(s));
    if (named.length === 0) return sentence;
    wrong.push(...named);
    if (replaced) return '';
    replaced = true;
    const lead = /^\s*/.exec(sentence)?.[0] ?? '';
    return `${lead}${withheld ? "I can't see your watchlist unless you share your book" : symbols.size === 0 ? 'Your watchlist is empty' : `${named[0]} is not on your watchlist`}.`;
  });
  return { text: out.join(''), wrong: [...new Set(wrong)] };
}

/** A follow-up chip must not carry a machine label ("watchlist-setup", "strong_setup"). */
export function plainChips(chips: string[]): string[] {
  return chips.filter((c) => !/\b(?:watchlist|strong)[-_]setups?\b/i.test(c));
}
