/**
 * "Add ADBE to my watchlist", answered by code before any model is asked.
 *
 * The request needs no model: either the reader can save it, and gets the confirm card, or they are
 * signed out on a site with accounts, and are told to sign in. It used to go to a model that is not
 * told who is signed in, so a guest waited 21.8 seconds to read "Your watchlist is empty." (live, 21 Dec).
 *
 * Only a message that is nothing but the request counts. "Should I add NVDA to my watchlist?",
 * "Would you add NVDA to my watchlist?", "Can I add bonds?", "Don't add NVDA" and "Add NVDA and tell me why
 * it fell" are left to the paths that already answer them.
 * A buy is never read here: a share count or an amount in the request leaves it to the trade log.
 */
import { offerText, type OfferedAction } from '@/lib/ai/action-offer';

export interface AddRequest {
  type: OfferedAction['type'];
  /** What the reader asked to add, in their words. */
  said: string;
  /** They named the list ("to my watchlist"), so it is a request to save even when the name is not one Lyra knows. */
  namesList: boolean;
  /** Typed in capitals in a message that is not all capitals, so it reads as a ticker. */
  capitals: boolean;
}

const POLITE = String.raw`(?:(?:please|pls|hey|hi|ok|okay|lyra)[,!]?\s+)*`;
/** "Would you add it?" asks what Lyra would do, so it is a request only with "please". */
const ASKING = String.raw`(?:(?:can|could|will)\s+(?:you|i|we)\s+(?:please\s+)?|would\s+you\s+please\s+|i(?:'d|\s+would)\s+like\s+(?:you\s+)?to\s+|i\s+want\s+(?:you\s+)?to\s+)?`;
const TAIL = String.raw`(?:\s+(?:please|for\s+me))*`;
const TO_A_LIST = new RegExp(String.raw`^${POLITE}${ASKING}(?:add|put|save|include)\s+(.{1,60}?)\s+(?:to|on|onto|in|into)\s+(?:my|the)\s+(watch\s?list|portfolio|holdings|book)${TAIL}$`, 'i');
const TO_WATCH = new RegExp(String.raw`^${POLITE}${ASKING}(?:watch|track)\s+(.{1,60}?)${TAIL}$`, 'i');

export function addRequest(message: string): AddRequest | null {
  const asked = message.replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim().replace(/[\s.!?]+$/, '');
  const listed = TO_A_LIST.exec(asked);
  const match = listed ?? TO_WATCH.exec(asked);
  if (!match) return null;
  const said = match[1].replace(/^(?:the|some|an?)\s+/i, '').replace(/\s+(?:stock|shares?)$/i, '').trim();
  // "10 shares of NVDA", "$500 of NVDA": an amount, so a trade and not a name for a list.
  if (!said || /^\$?\d[\d,.]*\s/.test(said)) return null;
  return {
    type: listed && !/^watch/i.test(listed[2]) ? 'add_portfolio' : 'add_watchlist',
    said,
    // "Can I add bonds to my portfolio?" is a question, unless it names a company Lyra knows.
    namesList: Boolean(listed) && !/\b(?:can|could|will) (?:i|we)\b/i.test(asked),
    capitals: said === said.toUpperCase() && asked !== asked.toUpperCase(),
  };
}

const COMPANY_TAIL = /\s+(?:inc|incorporated|corp|corporation|co|company|ltd|limited|plc|group|holdings?|technolog(?:y|ies)|platforms|systems|software|networks)$/;
const bareName = (name: string) => {
  let bare = name.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9&]+/g, ' ').trim();
  while (COMPANY_TAIL.test(bare)) bare = bare.replace(COMPANY_TAIL, '');
  return bare;
};

/** Words that stand for a name already talked about. They are never a ticker unless typed in capitals. */
const NOT_A_NAME = new Set(['a', 'i', 'it', 'this', 'that', 'them', 'these', 'those', 'all', 'one', 'now', 'some', 'more', 'any']);

/**
 * The ticker the reader meant: a company name or ticker on the lists Lyra has, else (only when they
 * named the list) whatever they typed in capitals, which the save then checks. Null when it is not
 * plain, and never a guess between two: "Alphabet" has two tickers.
 */
export function addedSymbol(request: AddRequest, names: readonly { symbol: string; name?: string | null }[]): string | null {
  const word = request.said.replace(/^\$/, '');
  const pronoun = NOT_A_NAME.has(word.toLowerCase());
  if (pronoun && !request.capitals) return null;
  const wanted = bareName(word);
  const byName = new Set(names.filter((row) => row.name && wanted && bareName(row.name) === wanted).map((row) => row.symbol));
  if (byName.size === 1) return [...byName][0];
  const upper = word.toUpperCase();
  if (names.some((row) => row.symbol === upper)) return upper;
  if (byName.size > 1) return null;
  return request.namesList && request.capitals && !pronoun && /^(?=.*[A-Z])[A-Z0-9]{1,6}(?:[.-][A-Z0-9]{1,3})?$/.test(word) ? word : null;
}

export interface AddReply {
  text: string;
  symbol: string | null;
  /** The change the confirm card offers; null when there is nothing to confirm. */
  offer: OfferedAction | null;
  link?: { href: string; label: string };
}

/**
 * What the app says to the request, or null to leave it to the model. `guest` is a signed-out reader on a
 * site with accounts: saving needs one, so they are told that and that nothing was saved. Everyone else
 * gets the card for a watchlist, or is told the name is already there. A reader's own "add to my
 * portfolio" stays with the model path, which asks for the shares and price the same way it did.
 */
export function addReply(request: AddRequest, reader: { guest: boolean; names: readonly { symbol: string; name?: string | null }[]; watching: ReadonlySet<string> }): AddReply | null {
  const symbol = addedSymbol(request, reader.names);
  if (reader.guest) {
    if (!symbol && !request.namesList) return null;
    const list = request.type === 'add_watchlist' ? 'watchlist' : 'portfolio';
    return { text: `Sign in to add ${symbol ?? 'names'} to your ${list}.\nNothing was added.`, symbol, offer: null, link: { href: '/auth/login', label: 'Sign in' } };
  }
  if (!symbol || request.type !== 'add_watchlist') return null;
  if (reader.watching.has(symbol)) return { text: `${symbol} is already on your watchlist.`, symbol, offer: null, link: { href: '/watchlist', label: 'Open your watchlist' } };
  const offer: OfferedAction = { type: request.type, symbol };
  return { text: offerText(offer), symbol, offer };
}
