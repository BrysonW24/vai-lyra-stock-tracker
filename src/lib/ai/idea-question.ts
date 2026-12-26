/**
 * Two questions Ask answers with evidence and a pretend trade, written by code with no model (review fix list rows 3
 * and 5, approved by the founder on 25 Dec 2026): whether to buy one name, and what is new to look at. Here is how each is
 * recognised, and the shape both answers share. What is in them is read in idea-answer.ts.
 *
 * Narrow on purpose: a question missed goes where it went before. One taken by mistake would answer something else.
 */
import { asksForAdvice } from '@/lib/ai/advice-question';
import { askedNames } from '@/lib/ai/asked-names';
import type { SignalRow } from '@/types/scanner';

export interface IdeaLine {
  fact: string;
  source: string;
}

export interface IdeaAnswer {
  symbol: string;
  company: string;
  price: string;
  move: { text: string; tone: 'up' | 'down' | 'flat' };
  /** For, Against, and how past strong setups turned out. A group with no line is left out. */
  groups: { label: string; lines: IdeaLine[] }[];
  /** The other names on the same list: the logos to draw, how many there are, and the names. */
  others?: { symbols: string[]; name: string; names: string };
  /** Where the price is from, and what was not read. */
  note: string[];
}

const BUYING = /\b(?:buy|buying|invest|investing|get in|getting in|top up)\b/i;
/** These ask for an amount, or for a name to be picked: evidence on one name answers neither. */
const ANOTHER_QUESTION = /\bhow (?:much|many)\b|\b(?:what|which)\b.{0,20}\b(?:should|shall)\b/i;

const POLITE = String.raw`^\W*(?:(?:please|lyra|hey|ok|okay)[\s,]+)*`;
/** What follows "buy" when it is not a thing to do: "buy signals", "buy side". */
const NOT_AN_ORDER = String.raw`(?!\s+(?:signals?|setups?|zones?|ratings?|scores?|alerts?|side|backs?|prices?|the dip|and hold|now,? pay)\b)`;
const ORDERS = [
  new RegExp(String.raw`${POLITE}(?:go ahead and\s+)?(?:buy|purchase)\b${NOT_AN_ORDER}\s+\S`, 'i'),
  new RegExp(String.raw`${POLITE}(?:place|submit|put in|make)\s+(?:an?\s+|the\s+)?(?:buy\s+|market\s+)?(?:order|trade)\s+(?:for|to buy|in)\b`, 'i'),
  // "Can you buy ..." also asks how buying works, so it needs an amount or "for me".
  new RegExp(String.raw`${POLITE}(?:can|could|will|would) you\s+(?:please\s+)?(?:buy|purchase|place|submit)\b(?=.*(?:\bfor me\b|\d))`, 'i'),
];

/** 'question': "Should I buy NVDA?". 'order': "Buy 20 NVDA for me". */
export type BuyAsk = 'question' | 'order';

export function buyAsk(message: string): BuyAsk | null {
  const asked = message.replace(/\s+/g, ' ').trim();
  if (asksForAdvice(asked)) return BUYING.test(asked) && !ANOTHER_QUESTION.test(asked) ? 'question' : null;
  if (/\b(?:sell|short|watchlist|alert)\b/i.test(asked)) return null;
  return ORDERS.some((order) => order.test(asked)) ? 'order' : null;
}

/** "it", "this one", or no name at all: the page the reader is on, or the last name they wrote, is what is meant. */
const POINTS_BACK = new RegExp(
  [
    // "buy it", "invest in this one", "an order for that": it is the thing bought.
    String.raw`\b(?:buy|buying|purchase|invest(?:ing)? in|get(?:ting)? in(?:to)?|top up(?: on)?|(?:order|trade) (?:for|in|to buy))\s+(?:(?:\d+|some|more)\s+(?:of\s+)?)?(?:it|this|that)(?:\s+(?:one|stock|share|company|name))?(?=\s*(?:$|[?.!,])|\s+(?:now|here|today|tomorrow|for|before|after|at|on|if|while|when|or|and|instead)\b)`,
    // "is it a buy", "is this worth buying".
    String.raw`\bis\s+(?:it|this|that)(?:\s+(?:one|stock|share|company|name))?\s+(?:still\s+)?(?:a\s+(?:good\s+|strong\s+)?(?:buy|investment)|worth\s+(?:buying|investing in))\b`,
    String.raw`^\W*should i (?:buy|get in|invest)(?: now)?\W*$`,
  ].join('|'),
  'i',
);

/** The one scanned name a buy question is about. Null when it names none, or more than one. */
export function buyName(signals: readonly Pick<SignalRow, 'symbol' | 'companyName'>[], turns: readonly string[], screen: string | null): string | null {
  const asked = turns.at(-1) ?? '';
  const only = (names: string[]) => (names.length === 1 ? names[0]! : null);
  const named = askedNames(signals, asked, null);
  if (named.length > 0 || !POINTS_BACK.test(asked)) return only(named);
  const open = askedNames(signals, '', screen);
  if (open.length > 0) return only(open);
  const before = turns.slice(0, -1).reverse().map((turn) => askedNames(signals, turn, null)).find((names) => names.length > 0);
  return only(before ?? []);
}

/** The one listed name a buy question is about when the scan has no row for it. `listed` is the names Lyra knows of. */
export function notScannedName(signals: Parameters<typeof buyName>[0], listed: Parameters<typeof buyName>[0], turns: readonly string[], screen: string | null): string | null {
  if (askedNames(signals, turns.at(-1) ?? '', null).length > 0) return null;
  const symbol = buyName(listed, turns, screen);
  return symbol && !signals.some((row) => row.symbol === symbol) ? symbol : null;
}

const ASKS_FOR_IDEAS = [
  /\bwhat(?:['\u2019]s| is| are)? new on (?:the |my )?radar\b/i,
  /^\W*(?:(?:do you have|have you got|got|give me|show me|find me|are there|is there)\s+)?(?:any|a|an|some)\s+(?:(?:new|fresh|good|other|stock|share|trade|trading)\s+)*ideas?\b(?!\s+(?:how|what|why|when|where|whether|who|which|on|in|of|about|if|for(?!\s+(?:me|us|today|tomorrow|this week)\b)))/i,
  /\b(?:any|show me|what are the) new names\b(?: (?:today|to (?:watch|look at)))?\W*$/i,
];

export function asksForIdeas(message: string): boolean {
  const asked = message.replace(/\s+/g, ' ').trim();
  return ASKS_FOR_IDEAS.some((pattern) => pattern.test(asked));
}

/** The same answer as plain text: what a follow-up question sends, so the model knows what the reader was shown. */
export const ideaAsText = (text: string, idea: IdeaAnswer): string =>
  [
    text,
    `${idea.symbol} (${idea.company}) ${idea.price}, ${idea.move.text}`,
    ...idea.groups.flatMap(({ label, lines }) => [`${label}:`, ...lines.map(({ fact, source }) => `- ${fact} (${source})`)]),
    ...(idea.others ? [`Also on the list: ${idea.others.names}.`] : []),
    ...idea.note,
  ].join('\n');
