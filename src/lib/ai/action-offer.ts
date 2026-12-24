/**
 * The offer that goes with a confirm card, written by code.
 *
 * With actions switched on, a reader can ask Lyra to add a ticker to their watchlist or portfolio;
 * the model proposes it and the reader confirms on a card. A model asked to do that tends to answer
 * "Add NVDA to your watchlist? Tap confirm below." - which, word for word, is an instruction to act
 * on a named stock, and the advice guard stops the whole answer. No wording rule could tell that
 * sentence from "Add NVDA to your watchlist and go long" without being talked around (three review
 * passes tried), so the guard stays strict and the offer is not left to the model: when its wording
 * is stopped and the reader asked for the action in so many words, chat shows this text with the
 * card instead of a refusal.
 *
 * Two limits keep that from becoming a way around the guard:
 *   * ONLY RECORD-KEEPING ACTIONS. Adding a ticker to a watchlist, or recording a holding the
 *     reader already has. Never a buy: a "log a $5,000 buy" card whose amount the model chose,
 *     shown after the guard stopped the model's advice, would be a position size delivered by code.
 *     (A reader who types "log a $1,500 buy in AMD" is handled before any model is asked.)
 *   * ONLY WHAT WAS ASKED FOR. The reader's own message must name the ticker AND say where it is to
 *     go. "Should I add NVDA?" names no watchlist and no portfolio, so nothing is offered.
 *
 * One case of a trade is offered, and it is not the one the first limit rules out. A reader says
 * "note down my HLDN trade, it came to 500 dollars"; the model proposes the log and writes no words
 * at all, so the reader got a refusal where a card belonged (seen on 24 Dec 2026). Nothing the
 * model said was stopped, and the ticker and the amount are both the reader's own: see
 * tradeOfferText. A buy offered after stopped advice, or with an amount the reader never gave,
 * is still never shown.
 */
export interface OfferedAction {
  type: 'add_watchlist' | 'add_portfolio';
  symbol: string;
}

/** Tickers are letters, digits, dots and hyphens; only the dot means something to a regex. */
const literal = (symbol: string) => symbol.toUpperCase().replaceAll('.', '\\.');

/** What the reader must have said, in their own words, for each action to count as asked for. */
const ASKED_FOR: Record<OfferedAction['type'], RegExp> = {
  // "add NVDA to my watchlist", "watch NVDA", "track NVDA", "alert me on NVDA"
  add_watchlist: /\b(?:WATCH ?LIST|WATCH|TRACK|ALERTS?)\b/,
  // "add NVDA to my portfolio", "put NVDA in my holdings", "record NVDA in my book"
  // (within one sentence - a full stop inside a ticker such as BRK.B does not end it)
  add_portfolio: /\b(?:ADD|PUT|SAVE|RECORD|TRACK)\b(?:[^.?!]|\.(?=\S))*\b(?:PORTFOLIO|HOLDINGS?|MY BOOK)\b/,
};

/**
 * A message that asks WHETHER to, or says not to, is not a request to do it. "Should I add NVDA to
 * my portfolio?" is a question the guard has just stopped the model answering; a card offering to
 * add it would read like a yes.
 */
const NOT_A_REQUEST = /\b(?:SHOULD (?:I|WE)|SHALL (?:I|WE)|OUGHT|DO YOU THINK|IS IT|WORTH|WHETHER|DON'?T|DO NOT|NOT|NEVER)\b/;

/** Whether an action is one that code may offer at all - a buy never is. */
export function isOfferable(action: { type: string; symbol: string }): action is OfferedAction {
  return action.type === 'add_watchlist' || action.type === 'add_portfolio';
}

/**
 * The reader asked, in so many words, for this app action on this ticker: their message names the
 * ticker and says where it is to go. A proposal the reader did not ask for is never offered.
 */
export function explicitlyAsked(question: string, action: OfferedAction): boolean {
  if (!/^[A-Za-z0-9.-]{1,12}$/.test(action.symbol)) return false;
  const asked = question.toUpperCase().replaceAll('’', "'");
  if (NOT_A_REQUEST.test(asked)) return false;
  const named = new RegExp(`(?<![A-Z0-9.])${literal(action.symbol)}(?![A-Z0-9])`).test(asked);
  return named && ASKED_FOR[action.type].test(asked);
}

/** First person, about the app, never about the stock - so it reads as an offer and passes the guard. */
export function offerText(action: OfferedAction): string {
  if (action.type === 'add_watchlist') return `I can add ${action.symbol} to your watchlist. Confirm below and it is done - you can undo it.`;
  return `I can add ${action.symbol} to your portfolio so Lyra tracks it. Enter the quantity and your buy price below, then confirm - you can undo it.`;
}

/**
 * "Write it down", a trade of the reader's own that has happened, and no word of a sale (the card
 * records a buy). "Put in an order for 500 of CNDL" is none of these: Lyra places no orders, and a
 * card there would record a trade that never happened.
 */
const WRITE_IT_DOWN = /\b(?:LOG|NOTE|RECORD|JOT|WRITE|SAVE|TRACK)\b/;
const A_TRADE = /\bMY\b[^.?!]{0,40}\b(?:TRADE|BUY|PURCHASE|FILL)\b|\b(?:BOUGHT|PURCHASED)\b/;
const A_SALE = /\b(?:SELL|SELLING|SOLD|SALE|SHORT|SHORTED|TRIM|TRIMMED)\b/;
/** The reason the answer check gives when a reply had no words left to show (src/lib/ai/prompts/chat.ts). */
const NO_WORDS = /empty after strip$/;

const SIGN = String.raw`(?:(?:US|AU?)?\$\s*)?$`;
const MONTH = '(?:JAN(?:UARY)?|FEB(?:RUARY)?|MAR(?:CH)?|APR(?:IL)?|MAY|JUNE?|JULY?|AUG(?:UST)?|SEPT?(?:EMBER)?|OCT(?:OBER)?|NOV(?:EMBER)?|DEC(?:EMBER)?)';
const CURRENCY = String.raw`(?:DOLLARS?|BUCKS|USD|AUD|US\s+DOLLARS?)\b`;
/** The number is money: "$500", "500 dollars". */
const MONEY_BEFORE = /\$\s*$/;
const MONEY_AFTER = new RegExp(String.raw`^\s*${CURRENCY}`);
/** The words around it say it is the whole of the trade: "buy of 500", "for 500", "it came to 500", "500 in all". */
const TOTAL_BEFORE = new RegExp(String.raw`\b(?:(?:BUY|PURCHASE|TRADE|FILL)\s+OF|FOR|(?:CAME|COMES|COMING)\s+TO|TOTAL(?:\s+OF|\s+WAS|:)?|TOTALLING|SPENT|SPENDING|COST(?:\s+ME)?|WORTH)\s+(?:(?:ABOUT|AROUND)\s+)?${SIGN}`);
const TOTAL_AFTER = new RegExp(String.raw`^\s*(?:${CURRENCY}\s*)?(?:IN\s+ALL|IN\s+TOTAL|TOTAL|ALL\s+UP|ALTOGETHER)\b`);
/** The price of one share, or a fee: never the total, even with a money sign. "At 500", "$25 each", "price $25", "$10 brokerage". */
const NOT_TOTAL_BEFORE = new RegExp(String.raw`(?:\bAT|@|\bPRICED?|\bPRICE\s+(?:OF|WAS|IS|PAID)|\b(?:FEES?|BROKERAGE|COMMISSION)(?:\s+(?:OF|WAS))?)\s*:?\s*(?:(?:ABOUT|AROUND|ROUGHLY)\s+)?${SIGN}`);
const NOT_TOTAL_AFTER = new RegExp(String.raw`^\s*(?:${CURRENCY}\s*)?(?:EACH|APIECE|A\s+PIECE|(?:PER|A|AN?\s+ORDINARY)\s+(?:SHARE|UNIT)|(?:IN\s+)?(?:FEES?|BROKERAGE|COMMISSION))\b`);
/** With no money sign or word, what follows can still say it is a count, a date, a time or a share of something. */
const COUNTED_AFTER = new RegExp(String.raw`^\s*(?:(?:[A-Z]+\s+){0,2}(?:SHARES?|UNITS?|STOCKS?|SHS)\b|(?:AM|PM|PERCENT|DAYS?|WEEKS?|MONTHS?|YEARS?|${MONTH})\b|%)|^[:/-]\d`);
const A_COUNT = /\d\s+(?:[A-Z]+\s+){0,2}(?:SHARES?|UNITS?|STOCKS?|SHS)\b/;

/**
 * Every total in the reader's words: "500 dollars", "$1,500", "buy of 2k", "it came to 830". A number counts only when
 * the words around it say so. A count ("500 shares", "500 HLDN"), the price of one share ("at 500", "$25 each"), a fee,
 * a date and a time do not: the card says "in all", so any of them there would be a wrong total in Lyra's own words.
 */
function totalsIn(asked: string, symbol: string): number[] {
  const ofTheName = new RegExp(String.raw`^\s+(?:OF\s+)?${literal(symbol)}(?![A-Z0-9])`);
  const totals: number[] = [];
  for (const found of asked.matchAll(/(?<![\d.])(\d[\d,]*(?:\.\d+)?)\s*(K|THOUSAND)?\b/g)) {
    const at = found.index ?? 0;
    const before = asked.slice(0, at);
    const after = asked.slice(at + found[0].trimEnd().length);
    if (NOT_TOTAL_BEFORE.test(before) || NOT_TOTAL_AFTER.test(after)) continue;
    const saidTotal = TOTAL_BEFORE.test(before) || TOTAL_AFTER.test(after);
    const money = MONEY_BEFORE.test(before) || MONEY_AFTER.test(after);
    // Beside a share count, bare money could be the price of one ("20 shares, $41.50"): only a said total counts.
    if (money ? !saidTotal && A_COUNT.test(asked) : !saidTotal || COUNTED_AFTER.test(after) || ofTheName.test(after)) continue;
    totals.push(Number(found[1]!.replaceAll(',', '')) * (found[2] ? 1000 : 1));
  }
  return totals;
}

/**
 * The words for a trade card when the model proposed logging a buy and wrote nothing itself, or null
 * when code may not offer it. It is offered only when no advice was stopped (the reply had no words),
 * and the reader's own message names the ticker, asks for a trade to be written down, gives this
 * amount as a total, and speaks of no sale. The amount is never one the model worked out.
 */
export function tradeOfferText(question: string, action: { type: string; symbol: string; side?: string; notional?: number } | null | undefined, refusal: string): string | null {
  if (!action || action.type !== 'log_trade' || action.side !== 'buy' || !NO_WORDS.test(refusal)) return null;
  const amount = action.notional;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0 || !/^[A-Za-z0-9.-]{1,12}$/.test(action.symbol)) return null;
  const asked = question.toUpperCase().replaceAll('\u2019', "'");
  if (NOT_A_REQUEST.test(asked) || A_SALE.test(asked) || !WRITE_IT_DOWN.test(asked) || !A_TRADE.test(asked)) return null;
  const named = new RegExp(`(?<![A-Z0-9.])${literal(action.symbol)}(?![A-Z0-9])`).test(asked);
  if (!named || !totalsIn(asked, action.symbol.toUpperCase()).includes(amount)) return null;
  return `I can log your ${action.symbol.toUpperCase()} trade as a buy, ${amount.toLocaleString('en-US')} in all.\nEnter the shares and the price you paid on the card, then confirm.`;
}
