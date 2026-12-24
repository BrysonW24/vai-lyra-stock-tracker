/**
 * Trading is off, so an answer that says an order was placed is always false. The sentence is replaced with
 * the truth and the rest of the answer stays. Narrow on purpose: only the reader's own order, or Lyra saying it
 * placed or bought something, and only as done. How an order works, a government contract, what the reader said
 * they did, and a sentence quoted for the reader to send are all left alone.
 */
import { splitSentences } from '@/lib/sentences';

export const NO_ORDER_PLACED = 'No order was placed: Lyra cannot place orders.';

const SENT = String.raw`(?:placed|submitted|executed|sent|put (?:in|through)|confirmed|gone through)`;
const JUST = String.raw`(?:(?:now|just|already|also|successfully|all|been) )*`;
const KIND = String.raw`(?:(?:buy|sell|market|limit|stop|purchase) )?(?:order|trade)`;
const WHO = String.raw`\b(?:I|Lyra)(?:['’]ve| have| has)?`;
/** The sentence says it of Lyra: "I've placed the order", "I have bought 20 shares", "Lyra has sold your HLDN". */
const LYRA_DID = [
  new RegExp(String.raw`${WHO} ${JUST}(?:went ahead and )?${SENT} (?:(?:the|your|an?|that|this) )?(?:[\w$.,]+ ){0,4}${KIND}\b`, 'i'),
  new RegExp(String.raw`${WHO} ${JUST}(?:went ahead and )?(?:bought|purchased|sold) (?:you )?(?:your |the |another )?(?:\d|[A-Z]{2,5}\b|(?:[\w,]+ )?shares\b)`),
];
/**
 * The sentence says it of the order: "Your order for 20 shares has been placed", "Your trade is now confirmed",
 * "Order placed." A bare "is" is how orders work ("your order is sent to the exchange"), so it needs now or already.
 */
const DONE_OF_IT = String.raw`(?:(?:has|have) ${JUST}|was (?:(?:now|just|already|successfully|being) )*|(?:is|are) (?:(?:now|just|already|successfully) )+)`;
const ORDER_DONE = [
  new RegExp(String.raw`\byour ${KIND}\b[^,;:]{0,60}? ${DONE_OF_IT}${SENT}\b`, 'i'),
  new RegExp(String.raw`\bthe ${KIND}\b[^,;:]{0,60}? has ${JUST}${SENT}\b`, 'i'),
  // Only as the whole statement: "Order placed: this is the time your broker received it" explains a word.
  new RegExp(String.raw`^(?![-*•\d])\W*(?:done\W+)?(?:your )?${KIND} (?:successfully )?${SENT}(?: successfully)?(?=\s*[.!]?\s*$|:? (?:for )?\d[\d,]* (?:[\w.]+ )?shares\b|\s+for [\w.]+\s*[.!]?\s*$)`, 'i'),
];
/** Openers that hold a word from LEAVE and still lead into a claim: "I can confirm that ...", "No problem, ...". */
const OPENERS = /\bI(?: can|['’]m (?:happy|pleased|glad) to| am (?:happy|pleased|glad) to) (?:now )?(?:confirm|say|tell you|report)(?: that)?\b|\bno (?:problem|worries)\b/gi;
/** Up to and including the claim: not a claim that it happened. After it these prove nothing ("... and it will fill at the open"). */
const LEAVE = /\b(?:not|never|no|if|once|when|whenever|whether|until|unless|after|before|as soon as|the moment|by the time|suppose|imagine|assum(?:e|ing)|would|could|can|will|cannot|you(?:['’]ve| have)? (?:said|say|told|mentioned|wrote)|say|type|write|tell|send (?:it|this|that)|example|(?:check|see|sure|verify) (?:that )?(?:your|the))\b|n['’]t\b/i;
/** Explaining how an order works. Not believed when the reader has just asked Lyra to place one. */
const EXPLAINS_BEFORE = /\b(?:means?|shows?|tells? you|lets you know)\b/i;
const EXPLAINS_AFTER = /^(?: [\w'’]+){0,4} (?:at|by|with|through) (?:your|the|a) (?:own )?(?:broker|exchange)\b|^ (?:only )?(?:if|once|when)\b/i;
/** Somebody else's order, or a question. */
const NOT_THEIRS = /\bcontract\b|\b(?:by|with|from) (?:(?:the|a|an|its|US|U\.S\.|Australian) )*(?:department|agency|army|navy|air force|government|customers?|suppliers?)\b|\?\s*$/i;
/** The reader told Lyra about a trade of their own, so "your order was executed" may be their words given back. */
const READER_TRADED = /\b(?:I(?:['’]ve| have)? (?:just |already )?(?:bought|sold|purchased|placed|put in)|my (?:\w+ ){0,3}(?:order|trade)\b[^.?!]*\b(?:placed|filled|executed|went through|gone through))\b/i;
/** The reader's last message asks Lyra to place one: "Place an order for 20 CNDL", "Can you buy 20 CNDL for me?" */
const READER_ASKED = /\b(?:place|submit|execute|make|put (?:in|through))\b[^.?!]{0,30}\b(?:order|trade)\b|(?:^|[.!?,]\s*|\b(?:please|you|to|and) )(?:buy|sell|purchase)\b(?! (?:signal|order|rating))/i;
const READER_ASKS_HOW = /\b(?:how|what|why|when|should|explain|can I|do I)\b/i;

/** Replaces the first such sentence with the truth and drops any more. `turns` are the reader's own messages. */
export function removeOrderClaims(text: string, turns: readonly string[]): { text: string; removed: boolean } {
  const last = turns.at(-1) ?? '';
  const asked = READER_ASKED.test(last) && !READER_ASKS_HOW.test(last);
  const readerTraded = !asked && turns.some((turn) => READER_TRADED.test(turn));
  const claims = (sentence: string) => {
    const said = sentence.replace(/["“][^"”]*["”]/g, ' ').replace(OPENERS, ' ').trim();
    if (NOT_THEIRS.test(said)) return false;
    const made = (rule: RegExp, ofOrder: boolean) => {
      const found = rule.exec(said);
      if (found === null) return false;
      const end = found.index + found[0].length;
      if (LEAVE.test(said.slice(0, end))) return false;
      return !ofOrder || asked || !(EXPLAINS_BEFORE.test(said.slice(0, end)) || EXPLAINS_AFTER.test(said.slice(end)));
    };
    return LYRA_DID.some((rule) => made(rule, false)) || (!readerTraded && ORDER_DONE.some((rule) => made(rule, true)));
  };
  let removed = false;
  const lines = text.split('\n').map((line) => {
    const sentences = splitSentences(line);
    if (!sentences.some(claims)) return line;
    const kept = sentences.flatMap((sentence) => {
      if (!claims(sentence)) return [sentence];
      if (removed) return [];
      removed = true;
      return [`${/^- /.test(sentence) ? '- ' : ''}${NO_ORDER_PLACED}`];
    });
    return kept.length > 0 ? kept.join(' ') : null;
  });
  return { text: removed ? lines.filter((line) => line !== null).join('\n') : text, removed };
}
