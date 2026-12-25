import { localDayIso } from '@/lib/local-day';
import { UNIVERSE_TICKERS } from '@/lib/universe';

export interface ParsedTradeIntent {
  /** 'sell' only from parseSellLogIntent: a sale the reader says they made, always with a typed count and price. */
  side: 'buy' | 'sell';
  symbol: string;
  notional: number;
  /** The share count and price the reader typed. Set together, and only for that wording. */
  shares?: number;
  price?: number;
  /** A brokerage fee the reader typed ("with a $9.50 fee"). Only with a typed share count and price. */
  fee?: number;
  /** The day the reader says they bought, as YYYY-MM-DD. Absent when they said none (today). */
  tradedOn?: string;
}

const MONTH_WORDS: string[][] = [
  ['jan', 'january'], ['feb', 'february'], ['mar', 'march'], ['apr', 'april'], ['may'], ['jun', 'june'],
  ['jul', 'july'], ['aug', 'august'], ['sep', 'sept', 'september'], ['oct', 'october'], ['nov', 'november'], ['dec', 'december'],
];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function ymd(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/** Today's calendar date in the reader's zone, as numbers (the instant is passed in so tests are not clock-bound). */
function todayParts(now: Date, zone: string | null | undefined): { y: number; m: number; d: number } {
  const [y, m, d] = localDayIso(now, zone).split('-').map(Number);
  return { y, m, d };
}

function validDay(y: number, m: number, d: number): boolean {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** A day the reader named, as YYYY-MM-DD, or null when it is not a date or is in the future. */
function parseDay(clause: string, now: Date, zone: string | null | undefined): string | null {
  const t = todayParts(now, zone);
  const today = ymd(t.y, t.m, t.d);
  const text = clause.toLowerCase().replace(/^on\s+/, '').replace(/,/g, '').trim();
  const shift = (days: number) => {
    const date = new Date(Date.UTC(t.y, t.m - 1, t.d - days));
    return ymd(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
  };
  if (/^(?:today|earlier(?:\s+today)?|this\s+(?:morning|afternoon|evening)|tonight)$/.test(text)) return today;
  if (/^yesterday(?:\s+(?:morning|afternoon|evening))?$/.test(text)) return shift(1);
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  let y: number | null = null, m = 0, d = 0;
  if (iso) { y = Number(iso[1]); m = Number(iso[2]); d = Number(iso[3]); }
  const dayFirst = text.match(/^(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3,9})(?:\s+(\d{4}))?$/);
  const monthFirst = text.match(/^([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(\d{4}))?$/);
  const named = dayFirst ?? monthFirst;
  if (named) {
    const monthWord = dayFirst ? named[2] : named[1];
    const dayWord = dayFirst ? named[1] : named[2];
    const idx = MONTH_WORDS.findIndex((words) => words.includes(monthWord));
    if (idx < 0) return null;
    m = idx + 1; d = Number(dayWord); y = named[3] ? Number(named[3]) : null;
  }
  if (m && d) {
    if (y === null) {
      // No year typed: the most recent such day that is not in the future.
      y = m > t.m || (m === t.m && d > t.d) ? t.y - 1 : t.y;
    }
    if (!validDay(y, m, d)) return null;
    const out = ymd(y, m, d);
    return out <= today ? out : null;
  }
  const weekday = text.match(/^(?:last\s+)?([a-z]+day)$/);
  if (weekday) {
    const idx = WEEKDAYS.indexOf(weekday[1]);
    if (idx < 0) return null;
    const todayIdx = new Date(Date.UTC(t.y, t.m - 1, t.d)).getUTCDay();
    const back = (todayIdx - idx + 7) % 7;
    return shift(back === 0 && text.startsWith('last') ? 7 : back);
  }
  return null;
}

const FEE_AMOUNT = String.raw`\$?\s*([0-9][0-9,]*(?:\.[0-9]+)?)`;
const FEE_BEFORE = new RegExp(String.raw`^(?:an?\s+|the\s+)?${FEE_AMOUNT}\s*(?:in\s+|of\s+)?(?:brokerage|fees?|commission)(?:\s+fees?)?$`, 'i');
const FEE_AFTER = new RegExp(String.raw`^(?:a\s+|the\s+)?(?:brokerage|fees?|commission)(?:\s+fees?)?\s*(?:of|was|were|:)?\s*${FEE_AMOUNT}$`, 'i');

/** A clause that is a fee. */
function feeOf(clause: string): number | null {
  const m = clause.match(FEE_BEFORE) ?? clause.match(FEE_AFTER);
  if (!m) return null;
  const value = parseAmount(m[1]);
  return value > 0 && value <= 1_000_000 ? Math.round(value * 100) / 100 : null;
}

/**
 * One clause holding BOTH a fee and a day with no separator between them ("a $5 fee yesterday",
 * "yesterday a $5 fee", "$5 brokerage on 2 Dec"): split it at a word boundary into a fee and a day, in
 * either order. null when it is not exactly that.
 */
function feeAndDay(clause: string, now: Date, zone: string | null | undefined): { fee: number; tradedOn: string } | null {
  const words = clause.split(/\s+/);
  for (let i = 1; i < words.length; i += 1) {
    const head = words.slice(0, i).join(' ');
    const tail = words.slice(i).join(' ');
    for (const [feePart, dayPart] of [[head, tail], [tail, head]] as const) {
      const fee = feeOf(feePart);
      const day = fee === null ? null : parseDay(dayPart.replace(/^on\s+/i, 'on '), now, zone);
      if (fee !== null && day) return { fee, tradedOn: day };
    }
  }
  return null;
}

/** What may follow the price in a strict buy: a fee and/or a day, in either order. Anything else rejects the sentence. */
function parseTail(rawTail: string, now: Date, zone: string | null | undefined): { ok: boolean; fee?: number; tradedOn?: string } {
  const tail = rawTail.replace(/[.!]\s*$/, '').trim();
  if (!tail) return { ok: true };
  const clauses = tail.split(/\s*(?:,|;|\+|\band\b|\bplus\b|\bwith\b|\bpaying\b|\bincluding\b)\s*/i).map((c) => c.trim()).filter(Boolean);
  let fee: number | undefined;
  let tradedOn: string | undefined;
  for (const clause of clauses) {
    const feeMatch = clause.match(FEE_BEFORE) ?? clause.match(FEE_AFTER);
    if (feeMatch) {
      const value = parseAmount(feeMatch[1]);
      if (fee !== undefined || !(value > 0) || value > 1_000_000) return { ok: false };
      fee = Math.round(value * 100) / 100;
      continue;
    }
    const day = parseDay(clause, now, zone);
    if (day && tradedOn === undefined) { tradedOn = day; continue; }
    const both = feeAndDay(clause, now, zone);
    if (both && fee === undefined && tradedOn === undefined) { fee = both.fee; tradedOn = both.tradedOn; continue; }
    return { ok: false };
  }
  return { ok: true, fee, tradedOn };
}

// Said before a trade without changing what it says: a greeting, a filler, or when it happened.
const DAY = String.raw`(?:mon|tues|wednes|thurs|fri|satur|sun)day`;
const WHEN = String.raw`earlier(?:\s+(?:today|this\s+(?:morning|afternoon|week)))?|today|yesterday(?:\s+(?:morning|afternoon|evening))?|tonight|this\s+(?:morning|afternoon|evening|week)|last\s+(?:night|week|month|${DAY})|on\s+${DAY}|${DAY}`;
const FILLER = new RegExp(String.raw`^(?:\s*(?:so|and|but|ok|okay|hey|hi|well|also|um|then|lyra|${WHEN})\b[,!.:]?)+\s*`, 'i');

/** The sentence without what may come before a trade ("ok", "hey", "this morning"). */
function withoutFiller(text: string): string {
  return text.replace(FILLER, '');
}

/**
 * A sentence is a trade only when it starts with the trade. This is everything allowed before the
 * words a pattern matches; a match that begins any later has other words in front ("Let's say I
 * bought...", "Perhaps I bought...") and is a message to the chat.
 */
const LEAD = /^(?:please\s+)?(?:(?:i|we)(?:['’]ve|\s+have)?\s+)?(?:just\s+)?(?:(?:made|placed|logged|log|recorded|record)\s+(?:a\s+)?(?:trade:\s*)?)?/i;

function startsWithTrade(sentence: string, pattern: RegExp): RegExpMatchArray | null {
  const match = sentence.match(pattern);
  return match && (match.index ?? 0) <= (sentence.match(LEAD)?.[0].length ?? 0) ? match : null;
}

/**
 * A question, a "what if\", a plan or a denial is a message to the chat, never a trade. Strict on
 * purpose: a real buy worded with one of these falls through, which is better than a wrong entry.
 */
function isNotATrade(text: string): boolean {
  if (/[?¿؟⁇⁈⁉﹖？❓❔]/.test(text)) return true;
  const opening = withoutFiller(text);
  return (
    /^(when|why|how|what|which|where|who|suppose|imagine|is\s+it)\b/i.test(opening) ||
    /^(can|may|have|has|had|am|was|are|were)\s+(i|we|you|they|it|my)\b/i.test(opening) ||
    /\b(if|whether|did|do|does|should|would|could|might|will|shall|maybe|wish|wished|almost|nearly|never|not|cannot|want|wanted|going\s+to|gonna|plan(?:ning)?\s+to|thinking|consider(?:ing)?|tempted|pretend|pretending|hypothetically|hypothetical|assuming|assume|let['’]?s\s+say|say\s+i|supposing)\b/i.test(text) ||
    /n['’]t\b/i.test(text) ||
    /\b(dont|didnt|havent|hasnt|hadnt|wasnt|isnt|cant|wont)\b/i.test(text)
  );
}

/** The most a typed share count and price may be. The API and the no-account log both use it. */
export function isTypedPair(shares: number, price: number): boolean {
  return shares > 0 && shares <= 1_000_000_000 && price > 0 && price <= 100_000_000;
}

/** Why a sale with such a fee is not logged, in the words the account's own save uses (log_sell_trade, migration 149). */
export const FEE_OVER_SALE = 'A fee cannot be more than the sale itself.';

/** A sale's fee is more than the sale brings in, rounded as migration 149 rounds the two. A fee of the whole sale is allowed. */
export function feeOverSale(shares: number, price: number, fee: number | undefined): boolean {
  const kept = (value: number) => Math.round(value * 10_000) / 10_000;
  return kept(fee ?? 0) > kept(shares * price);
}

function parseAmount(raw: string, suffix?: string): number {
  const base = Number(raw.replace(/,/g, ''));
  if (!Number.isFinite(base) || base <= 0) return 0;
  const mult = suffix?.toLowerCase() === 'm' ? 1_000_000 : suffix?.toLowerCase() === 'k' ? 1_000 : 1;
  return base * mult;
}

const AMOUNT = String.raw`\$?\s*([0-9][0-9,]*(?:\.[0-9]+)?)\s*([kKmM])?`;
const SYMBOL = String.raw`([A-Za-z][A-Za-z0-9.\-]{0,11})`;

// The strict forms: the whole sentence has to be the trade, so a question or any extra wording falls
// through. The ticker must be typed in capitals, which a company name or a plain word is not.
const NUMBER = String.raw`([0-9][0-9,]*(?:\.[0-9]+)?)`;
const TICKER = String.raw`([A-Za-z][A-Za-z0-9]{0,5}(?:[.\-][A-Za-z]{1,3})?)`;
const END = String.raw`(?:\s+(?:today|yesterday|this\s+morning))?\s*[.!]?$`;
const isTicker = (word: string) => word === word.toUpperCase();

/** What a price is quoted per. */
const PER_SHARE = String.raw`(?:each|apiece|a\s+piece|a\s+pop|a\s+share|per\s+(?:share|unit)|\/\s*(?:ea|share|unit))`;

/** "I bought 10 shares of NVDA at $180": the amount is the share count times the price. */
const SHARES_AT_PRICE = new RegExp(String.raw`^(?:(?:i|we)\s+)?(?:just\s+)?(?:bought|purchased)\s+${NUMBER}\s+shares?\s+of\s+${TICKER}\s+(?:at|@)\s*\$?\s*${NUMBER}(?:\s*${PER_SHARE})?(?:\s+(.*?))?\s*[.!]?$`, 'i');
/** "I bought 10 NVDA at $180 a pop": the same sale with no "shares of". The per-share word is optional. */
const COUNT_TICKER_AT_PRICE = new RegExp(String.raw`^(?:(?:i|we)\s+)?(?:just\s+)?(?:bought|purchased)\s+${NUMBER}\s+${TICKER}\s+(?:at|@)\s*\$?\s*${NUMBER}(?:\s*${PER_SHARE})?(?:\s+(.*?))?\s*[.!]?$`, 'i');
/** "log a $500 buy of NVDA". */
const LOG_BUY = new RegExp(String.raw`^(?:i\s+|please\s+)?(?:log|logged|record|recorded)\s+(?:a\s+)?${AMOUNT}\s+(?:buy|purchase)\s+(?:of|in)\s+${TICKER}${END}`, 'i');

function parseStrictBuy(input: string, now: Date, zone: string | null | undefined): ParsedTradeIntent | null {
  const shares = input.match(SHARES_AT_PRICE) ?? input.match(COUNT_TICKER_AT_PRICE);
  const logged = shares ? null : input.match(LOG_BUY);
  const symbol = shares?.[2] ?? logged?.[3];
  if (!symbol || !isTicker(symbol)) return null;
  if (shares) {
    // Rounded as the log stores them, so the card says exactly what is recorded.
    const count = Math.round(parseAmount(shares[1]) * 1_000_000) / 1_000_000;
    const price = Math.round(parseAmount(shares[3]) * 10_000) / 10_000;
    const notional = Math.round(count * price * 10_000) / 10_000;
    const tail = parseTail(shares[4] ?? '', now, zone);
    if (!tail.ok) return null;
    return isTypedPair(count, price) && notional > 0
      ? { side: 'buy', symbol, notional, shares: count, price, ...(tail.fee !== undefined ? { fee: tail.fee } : {}), ...(tail.tradedOn ? { tradedOn: tail.tradedOn } : {}) }
      : null;
  }
  const notional = parseAmount(logged![1], logged![2]);
  return notional > 0 ? { side: 'buy', symbol, notional } : null;
}

/** "I sold 10 shares of NVDA at $180", "sold 10 NVDA at $180 a share": the count and the price are both the reader's own. */
const SOLD_SHARES_AT_PRICE = new RegExp(String.raw`^(?:(?:i|we)\s+)?(?:just\s+)?sold\s+${NUMBER}\s+shares?\s+of\s+${TICKER}\s+(?:at|@)\s*\$?\s*${NUMBER}(?:\s*${PER_SHARE})?(?:\s+(.*?))?\s*[.!]?$`, 'i');
const SOLD_COUNT_TICKER_AT_PRICE = new RegExp(String.raw`^(?:(?:i|we)\s+)?(?:just\s+)?sold\s+${NUMBER}\s+${TICKER}\s+(?:at|@)\s*\$?\s*${NUMBER}(?:\s*${PER_SHARE})?(?:\s+(.*?))?\s*[.!]?$`, 'i');

/**
 * A sale the reader says they made, with the shares sold and the price of each. Only this whole-sentence wording
 * makes a card: a sale is never worked out from an amount and a quote, so "I sold $500 of NVDA" is not one (the
 * caller asks for the count and price, see detectSellLogIntent). A question is never a sale. It records what the
 * reader did and places no order.
 */
export function parseSellLogIntent(text: string, options: TradeIntentOptions = {}): ParsedTradeIntent | null {
  const { now = new Date(), readerZone: zone, held = [] } = options;
  const input = withoutSubjectFiller(withoutFiller(text.trim()));
  if (!input || isNotATrade(input) || /\b(short|shorted|option|options|call|put|margin)\b/i.test(input)) return null;
  const sold = input.match(SOLD_SHARES_AT_PRICE) ?? input.match(SOLD_COUNT_TICKER_AT_PRICE);
  const symbol = sold?.[2];
  if (!sold || !symbol) return null;
  // A ticker typed in lower case counts only when it is a name Lyra knows or one the reader holds, as for a buy.
  const upper = symbol.toUpperCase();
  if (!isTicker(symbol) && !UNIVERSE_SYMBOLS.has(upper) && !held.some((h) => h.toUpperCase() === upper)) return null;
  const count = Math.round(parseAmount(sold[1]) * 1_000_000) / 1_000_000;
  const price = Math.round(parseAmount(sold[3]) * 10_000) / 10_000;
  const notional = Math.round(count * price * 10_000) / 10_000;
  const tail = parseTail(sold[4] ?? '', now, zone);
  if (!tail.ok || !isTypedPair(count, price) || !(notional > 0)) return null;
  return { side: 'sell', symbol: upper, notional, shares: count, price, ...(tail.fee !== undefined ? { fee: tail.fee } : {}), ...(tail.tradedOn ? { tradedOn: tail.tradedOn } : {}) };
}

// "at $180" and "$180 a share" are prices. With no share count there is no amount to log.
const PRICE_ONLY = new RegExp(String.raw`^(?:(?:i|we)\s+)?(?:just\s+)?(?:bought|purchased)\s+${TICKER}\s+(?:(?:at|@)\s*\$?\s*${NUMBER}(?:\s+${PER_SHARE})?|(?:for\s*)?\$\s*${NUMBER}\s*${PER_SHARE}|for\s+${NUMBER}\s+${PER_SHARE})${END}`, 'i');

/** The ticker, when the reader typed a buy with a price and no amount ("I bought NVDA at $180"). */
export function detectPriceWithoutAmount(text: string): string | null {
  const input = withoutFiller(text.trim());
  if (isNotATrade(input)) return null;
  const symbol = input.match(PRICE_ONLY)?.[1];
  return symbol && isTicker(symbol) ? symbol : null;
}

const BUY_PATTERNS: RegExp[] = [
  new RegExp(String.raw`\b(?:(?:i|we)\s+)?(?:made|placed|logged|recorded)?\s*(?:a\s+)?(?:trade|buy|purchase|position|investment)\s+(?:of|for)?\s*${AMOUNT}\s+(?:to|into|in|of)\s+${SYMBOL}\b`, 'i'),
  new RegExp(String.raw`\b(?:(?:i|we)\s+)?(?:bought|purchased|added|invested|allocated|put)\s+${AMOUNT}\s+(?:to|into|in|of)?\s+${SYMBOL}\b`, 'i'),
  new RegExp(String.raw`\b(?:(?:i|we)\s+)?(?:bought|purchased|added)\s+${SYMBOL}\s+(?:(?:for|with)\s*|(?=\$))${AMOUNT}(?![0-9A-Za-z]|[.,][0-9])(?!\s*${PER_SHARE})`, 'i'),
];

const SELL_LOG_PATTERNS: RegExp[] = [
  // "log a $500 sale of NVDA"
  new RegExp(String.raw`^(?:i\s+|please\s+)?(?:log|logged|record|recorded)\s+(?:a\s+)?${AMOUNT}\s+(?:sell|sale)\s+(?:of|in)\s+${SYMBOL}${END}`, 'i'),
  new RegExp(String.raw`\b(?:i\s+)?(?:sold|sell|closed|exited|dumped)\s+(?:my\s+|all\s+(?:my\s+)?|out\s+of\s+)?(?:${AMOUNT}\s+(?:of\s+)?)?${SYMBOL}\b`, 'i'),
];

/**
 * True when the text is a declarative request to LOG a sell ("I sold $5k of NVDA", "closed my AMD").
 * parseSellLogIntent takes the one wording that has the shares and the price; for any other the caller
 * asks for those two, instead of dropping it into a generic answer. Deliberately does NOT fire on research questions ("should I sell NVDA?", "is it time to
 * sell?") so those still reach the AI as normal questions.
 */
export function detectSellLogIntent(text: string): boolean {
  const input = withoutFiller(text.trim());
  if (!input || isNotATrade(input)) return false;
  return SELL_LOG_PATTERNS.some((pattern) => startsWithTrade(input, pattern));
}

/** "I bought at $180" names no stock: a small word in that place is not a ticker. */
function isPlainWord(word: string): boolean {
  if (/^(at|for|with)$/i.test(word)) return true;
  return word !== word.toUpperCase() && /^(in|of|into|to|on|it|them|some|more|that|this|the|a|an|shares?|stock|another)$/i.test(word);
}

/** "I also bought", "we then bought": a filler word between the subject and the verb. */
const withoutSubjectFiller = (sentence: string): string => sentence.replace(/^((?:please\s+)?(?:i|we)(?:['\u2019]ve|\s+have)?\s+)(?:also|then)\s+/i, '$1');

const UNIVERSE_SYMBOLS = new Set(UNIVERSE_TICKERS.map((t) => t.symbol.toUpperCase()));

export interface TradeIntentOptions {
  /** The moment the reader typed it; relative dates ("yesterday") count from here. Defaults to now. */
  now?: Date;
  /** The reader's IANA zone (sent with the chat request); anything invalid falls back to Sydney (localDayIso). */
  readerZone?: string | null;
  /**
   * The reader's own book. A ticker typed in lower case ("I bought 10 eggs at $5") makes a card only if
   * it is a name Lyra knows or one the reader holds; an upper-case ticker is taken as typed.
   */
  held?: readonly string[];
}

export function parseTradeLogIntent(text: string, options: TradeIntentOptions = {}): ParsedTradeIntent | null {
  const { now = new Date(), readerZone: zone, held = [] } = options;
  const input = withoutSubjectFiller(withoutFiller(text.trim()));
  if (!input || isNotATrade(input) || /\b(sell|sold|short|option|call|put option|live|margin)\b/i.test(input)) return null;

  const strict = parseStrictBuy(input, now, zone);
  if (strict) return strict;

  for (const pattern of BUY_PATTERNS) {
    const match = startsWithTrade(input, pattern);
    if (!match) continue;

    const symbolFirst = /^[A-Za-z]/.test(match[1]) && !/^[0-9]/.test(match[1]);
    const symbol = symbolFirst ? match[1] : match[3];
    const amountRaw = symbolFirst ? match[2] : match[1];
    const suffix = symbolFirst ? match[3] : match[2];
    const notional = parseAmount(amountRaw, suffix);
    if (symbol && notional > 0 && !isPlainWord(symbol)) {
      const upper = symbol.toUpperCase();
      if (symbol !== upper && !UNIVERSE_SYMBOLS.has(upper) && !held.some((h) => h.toUpperCase() === upper)) continue;
      return { side: 'buy', symbol: symbol.toUpperCase(), notional };
    }
  }

  return null;
}
