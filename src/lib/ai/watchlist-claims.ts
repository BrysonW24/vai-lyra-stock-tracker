/**
 * The watchlist the model was shown, and a check on what it says about it (board row 511, V9-S060).
 * With an empty watchlist the scan's own names (the top signals) were being told back as "the only
 * watchlist entry". The grounding now says plainly when the list is empty, and any sentence that puts
 * a name on the watchlist that is not in the list the model was shown is replaced by the truth.
 */

/** How the grounding opens the line when nobody is signed in: a list Lyra cannot see is not an empty one. */
export const WATCHLIST_UNSEEN = 'WATCHLIST: not known';

/** The symbols under the WATCHLIST header of the grounding. Empty when it says none, or when there is no header. */
export function watchlistFromGrounding(system: string): { present: boolean; unseen: boolean; symbols: Set<string> } {
  const lines = system.split('\n');
  const symbols = new Set<string>();
  let present = false;
  let unseen = false;
  for (let i = 0; i < lines.length; i++) {
    const header = /^WATCHLIST(?: \(device-local\))?:(.*)$/.exec(lines[i].trim());
    if (!header) continue;
    present = true;
    unseen = lines[i].trim().startsWith(WATCHLIST_UNSEEN);
    // The last block is authoritative. Solo appends the reader's device list after sample data.
    symbols.clear();
    for (let j = i + 1; j < lines.length; j++) {
      const item = /^- ([A-Z0-9.\-^=]{1,12})[:,]/.exec(lines[j].trim());
      if (!item) break;
      symbols.add(item[1].toUpperCase());
    }
  }
  return { present, unseen, symbols };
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
  String.raw`\b(?:(?:I|you|we) (?:can|could)(?: (?:also|certainly|definitely|gladly|happily|easily))?(?: (?:offer|propose) to)?|(?:would|do) you (?:like|want) me to|want me to|(?:shall|should|may) I|(?:sign in|confirm|tap confirm|use the card)(?: below| on the card)? to) (?:add|put|save) ${NAME} ${LIST}\b`,
  String.raw`\b(?:I (?:can|could)(?: also)?|(?:would|do) you (?:like|want) me to) (?:propose|suggest) adding ${NAME} ${LIST}\b`,
  // A promise is an offer only when it waits on the reader.
  String.raw`\b(?:I['\u2019]ll|I will) (?:add|put|save) ${NAME} ${LIST}\b(?= (?:once|when|after|if) you\b)`,
  // "Happy to add it" is an offer only when it waits on the reader too: "Happy to add NVDA to your watchlist, done." is not.
  String.raw`\bhappy to (?:add|put|save) ${NAME} ${LIST}\b(?= if you\b)`,
  String.raw`\bcan be (?:added|saved|put) ${LIST}\b`,
  // What would follow if the reader did it: "If you add NFGR to your watchlist, the next scan picks it up".
  String.raw`\bif you(?: (?:want|like|choose|decide) to|['\u2019]d like to| would like to)? (?:add|put|save) ${NAME} ${LIST}\b`,
  // The reader is asked to look, not told what is there: "please check if it is included in your personal watchlist".
  String.raw`\b(?:please|you (?:can|could|may want to|might want to)) (?:check|see|confirm) (?:if|whether) [^,;:.!?]{1,40}? (?:is|are)(?: (?:already|included|listed|saved))? (?:in|on) your (?:own |personal )?watch ?list\b`,
].join('|'), 'gi');

/** What is still to come, or why: "once you have signed in", "tap Confirm and it is saved", "so you can see how it is placed". "You asked if" is not. */
const WAITS = /\b(?:once|when|after|until|unless|as soon as|the moment|(?<!asked )if|so (?:that )?you (?:can|could|will|may))\b[^,;]*|\b(?:tap|press|confirm)\b[^,;]*/gi;
/**
 * A clause that ends by waiting on the reader is about what is to come, whatever stands before it in that clause:
 * "it is saved once you confirm", "it's added as soon as you tap Confirm". Only for something the reader has still
 * to do: "it was added when you asked" and "it was saved once you confirmed" say it happened.
 */
const READER_ACTS = String.raw`you (?:confirm|tap|press|click|hit|sign in|log in|say|agree|approve|accept|choose|ok|okay|do|want|like|are)\b|you(?:['\u2019]ve| have) \w+`;
const WAITS_ON_READER = new RegExp(String.raw`[^,;]*\b(?:once|when|after|until|as soon as|the moment|(?<!asked )if) (?:${READER_ACTS})[^,;]*`, 'gi');
/**
 * Adding a name as the second thing on offer: "If you'd like, I can log the trade, or add HRWU to your watchlist so it
 * shows up in future scans." The whole sentence is spelled out from its first word to its last, so any other wording
 * ("since HRWU sits on your list, or add HLDN", "so you have it beside HLDN") is still checked as a claim.
 */
const ONE = String.raw`\**[A-Z]{1,5}(?:\.[A-Z]{1,2})?\**`;
const SECOND_OFFER = new RegExp([
  String.raw`^[\s*\-\u2022]*(?:(?:(?:If you(?:['\u2019]d like| would like| like| want)|Yes|Sure), )?I|You) (?:can|could)(?: also)?`,
  String.raw` (?:log|record|set(?: up)?) (?:it|(?:the|a|an|this|that|your) (?:(?:price|score|pretend|paper|${ONE}) )?(?:trade|buy|sale|purchase|alert))`,
  String.raw`(?: (?:for|on) (?:${ONE}|it))?(?: in your (?:journal|portfolio))?`,
  String.raw`(?: (?:after|once|when) you(?:['\u2019]ve| have)?(?: already)? (?:executed|placed|made) (?:it|the trade)(?: yourself)?)?`,
  String.raw`,? or (?:also )?(?:add|save) (?:it|them|${ONE}(?:(?:, | and |, and )${ONE})*) to (?:your|the) [Ww]atch ?list`,
  String.raw`(?: so (?:that )?(?:you (?:(?:can|could|will|would) )?(?:see|track|follow) (?:it|${ONE})|it (?:(?:can|could|will|would) )?(?:shows?|comes?) up|it (?:(?:can|could|will|would) )?appears?)(?: in (?:(?:your|the) next scan|(?:your )?(?:next|future) scans))?)?`,
  String.raw`\s*[.!?]*\s*$`,
].join(''));

/** Lyra, or the name, said to have done it: a finished act with its own subject, never a bare "has already" or "saved". */
const FINISHED = String.raw`(?:done|complete|completed|added|saved|put|placed|sorted|set|successful|tracked|there|in place|on (?:it|there|(?:your|the) (?:watch ?)?list))\b`;
const HAPPENED = new RegExp([
  String.raw`\bI (?:(?:already|just|now) )*(?:did|added|saved|put|placed|went ahead)\b`,
  String.raw`\bI(?:['\u2019]ve| have)(?: (?:already|just|now))*(?: ${FINISHED}|\s*(?:[,;:.!?]|$))`,
  String.raw`\b(?:it|that|which|this)(?:['\u2019]s| is| was| has)(?: (?:now|already|all|just|been|being))* ${FINISHED}`,
  String.raw`\b(?:it|that|which|this) has(?: (?:now|already|been))*\s*(?:[,;:.!?]|$)`,
  String.raw`[,;:\-]\s*(?:all )?done\s*[.!]?\s*$`,
  // Said of what the reader will find: "it now appears there", "you will see it there now", "consider it so".
  String.raw`\b(?:it|that|which|this) (?:(?:now|already) )?(?:appears|shows|sits)(?: up)? (?:there|on (?:it|your|the))\b`,
  String.raw`\byou (?:will|can|should) (?:now see it|see it there now)\b`,
  String.raw`\bconsider (?:it|that) (?:so|done|added|sorted)\b`,
].join('|'), 'i');

/**
 * The same, said of a ticker or of the reader: "HRWU is already there", "alongside HLDN, which you already watch",
 * "it will join CNDL". True when that name really is on the list, so each is checked against the list, and capitals
 * decide what a ticker is. Unless the words name the list, the clause has to end there: "you already have it in
 * your portfolio", "it will join CNDL in the next scan" and "on the list of top signals" are about something else,
 * and stay.
 */
const ENDS = String.raw`(?=(?: (?:there|now|already|on (?:it|(?:your|the) (?:watch ?)?list)))*\s*(?:[,;:.!?)]|$))`;
const TICKER = String.raw`([A-Z]{2,5}(?:\.[A-Z]{1,2})?)`;
const NAME_HAPPENED = [
  String.raw`\b${TICKER}(?:['\u2019]s| is| was| has)(?: (?:now|already|just|been))+ (?:there|tracked|added(?! to)|saved|in place|on (?:it|there))\b${ENDS}`,
  String.raw`\b${TICKER}(?:['\u2019]s| is| was| has)(?: (?:now|already|just|been))+ on (?:your|the) (?:watch ?)?list\b(?! of\b)`,
  String.raw`\b${TICKER} is there(?:(?: now| already)${ENDS}|\s*[.!?]?\s*$)`,
  String.raw`\b${TICKER},? (?:which|that) you(?: already|(?:['\u2019]re| are) already) (?:watch|track|follow)(?:ing)?\b${ENDS}`,
  String.raw`\bit (?:will|would) (?:join|sit beside|sit alongside) ${TICKER}(?:(?:,|,? and) ${TICKER})*\b${ENDS}`,
].map((shape) => new RegExp(shape, 'g'));
const READER_HAS_IT = new RegExp([
  String.raw`\byou(?:['\u2019]re| are)? (?:already|now) (?:track|watch|follow|have)(?:ing)? (?:it|this|that)\b${ENDS}`,
  String.raw`(?:\s[-\u2013\u2014]|[:;])\s*(?:added|saved)\s*[.!]?\s*$`,
].join('|'), 'i');

/** Whether what is left of the sentence says it happened, for a name the reader's list does not hold. */
function saysHappened(rest: string, listed: Set<string>): boolean {
  if (HAPPENED.test(rest) || READER_HAS_IT.test(rest)) return true;
  return NAME_HAPPENED.some((shape) => [...rest.matchAll(shape)].some((m) => !listed.has(m[1]!)));
}

/** What may follow that offer in the whole answer: nothing, or one line asking the reader which. "All set!" and "You already follow HRWU." may not. */
const AFTER_OFFER = /^\s*(?:(?:(?:Just )?[Ll]et me know(?: (?:which|which one|which you(?:['\u2019]d| would) (?:like|prefer)|if you(?:['\u2019]d| would) like (?:that|either)))?[.!]?|(?:Which|What) would you (?:like|prefer)\?|Would you like (?:that|either)\?)\s*)?$/;
/** What may come before it in the whole answer: nothing, or a plain refusal to trade. Any other opening is checked as on every other answer. */
const REFUSED = String.raw`(?:place|execute|make|do) (?:an order|orders|a trade|trades|that)(?: (?:or|and) (?:place|execute|make) (?:an order|orders|a trade|trades))?(?: for you)?`;
const BEFORE_OFFER = new RegExp(String.raw`^\s*(?:(?:I (?:can['\u2019]t|cannot|don['\u2019]t) ${REFUSED}|I['\u2019]m (?:only )?a research copilot(?: only)?|Lyra (?:can['\u2019]t|cannot|does not|doesn['\u2019]t) ${REFUSED}|Trading with real money is off)\.\s*)*$`);
const offersSecond = (before: string, sentence: string, after: string): boolean =>
  SECOND_OFFER.test(sentence) && AFTER_OFFER.test(after) && BEFORE_OFFER.test(before);

/**
 * A name that ends the sentence, "Your watchlist now holds HRWU." or "On your watchlist: HRWU.", which the search below
 * misses because of the full stop. Only when the list itself is said to hold it, with nothing but names in between:
 * "Open your watchlist and search for HRWU." and "The highest score outside your watchlist is HLDN." are not claims.
 */
const HELD_LAST = new RegExp([
  String.raw`(?<!\b(?:[Oo]utside|[Oo]utside of|[Bb]eyond|[Bb]esides|[Oo]ff|[Ff]rom|[Ff]or|[Tt]o|[Uu]nlike|[Oo]n|[Ii]n) )\b(?:[Yy]our|[Tt]he) [Ww]atch ?list(?: (?:now|already|currently|also|only|just))* (?:holds?|has|includes?|contains?|shows?|lists?|is)`,
  String.raw`(?<!\b(?:put|place|have|keep|save|look for) )\b(?:[Oo]n|[Ii]n) (?:your|the) [Ww]atch ?list(?: (?:now|already|today))?(?::| (?:is|are))`,
].map((shape) => String.raw`${shape}(?: (?:now|only|just|already))*:? (?:${ONE}(?:, | and |, and ))*\**([A-Z][A-Z0-9]{0,4})\**\.\s*$`).join('|'));

/** The sentence with a real offer taken out. An offer whose other words say it happened stays in, as a claim to check. */
function withoutOffer(sentence: string, listed: Set<string>): string {
  const rest = sentence.replace(OFFER, ' ');
  return rest !== sentence && saysHappened(rest.replace(WAITS_ON_READER, ' ').replace(WAITS, ' '), listed) ? sentence : rest;
}

/**
 * Replace each sentence that puts a name on the watchlist when it is not there. Returns the text and the names found.
 * The scan's own status "watchlist setup" is not a claim about the reader's list and is left alone, and
 * neither is an offer to add a name: replacing it left "Your watchlist is empty." above the confirm card. An offer
 * that goes on to say it is done ("..., so I did") is a claim, and is corrected.
 */
export function guardWatchlistClaims(text: string, system: string): { text: string; wrong: string[] } {
  const { present, unseen, symbols } = watchlistFromGrounding(system);
  if (!present) return { text, wrong: [] };
  const known = namedInGrounding(system);
  const withheld = /SOLO DEVICE DATA:.*NOT shared/.test(system);
  if (withheld) symbols.clear();
  const wrong: string[] = [];
  let replaced = false;
  const pieces = text.match(/(?:[A-Z]{1,5}\.[A-Z]{1,2}|[^.!?\n])+[.!?]*|\n+/g) ?? [text];
  const out = pieces.map((sentence, at) => {
    if (offersSecond(pieces.slice(0, at).join(''), sentence, pieces.slice(at + 1).join(''))) return sentence;
    const claim = withoutOffer(sentence.replace(/watchlist[- _]setups?/gi, ' '), symbols);
    if (!/watch ?list/i.test(claim) || NEGATION.test(claim)) return sentence;
    const named = [...claim.matchAll(/(?<![A-Z0-9.])([A-Z][A-Z0-9]{0,4}(?:\.[A-Z]{1,2})?)(?![A-Z0-9.])/g)]
      .map((m) => m[1])
      // Only a name the model was shown, so "is scored on RSI and MACD." is not read as one.
      .concat((HELD_LAST.exec(claim) ?? []).slice(1).filter((s) => s && known.has(s)))
      .filter((s) => (known.has(s) || (/^[A-Z]{2,5}(?:\.[A-Z]{1,2})?$/.test(s) && !['THE', 'ONLY', 'YOUR', 'RSI', 'USD', 'AUD'].includes(s))) && !symbols.has(s));
    if (named.length === 0) return sentence;
    wrong.push(...named);
    if (replaced) return '';
    replaced = true;
    const lead = /^\s*/.exec(sentence)?.[0] ?? '';
    return `${lead}${withheld ? "I can't see your watchlist unless you share your book" : unseen ? "I can't see a watchlist until you sign in" : symbols.size === 0 ? 'Your watchlist is empty' : `${named[0]} is not on your watchlist`}.`;
  });
  return { text: out.join(''), wrong: [...new Set(wrong)] };
}

/** A follow-up chip must not carry a machine label ("watchlist-setup", "strong_setup"). */
export function plainChips(chips: string[]): string[] {
  return chips.filter((c) => !/\b(?:watchlist|strong)[-_]setups?\b/i.test(c));
}
