/**
 * "Add ADBE to my watchlist", answered by code before any model is asked.
 *
 * The request needs no model: either the reader can save it, and gets the confirm card, or they are
 * signed out on a site with accounts, and are told to sign in. It used to go to a model that is not
 * told who is signed in, so a guest waited 21.8 seconds to read "Your watchlist is empty." (live, 21 Dec).
 *
 * Only a message that is nothing but the request counts. "Should I add NVDA to my watchlist?",
 * "Don't add NVDA" and "Add NVDA and tell me why it fell" are left to the paths that already answer them.
 * A buy is never read here: a share count or an amount in the request leaves it to the trade log.
 */
import type { OfferedAction } from '@/lib/ai/action-offer';

export interface AddRequest {
  type: OfferedAction['type'];
  /** What the reader asked to add, in their words. */
  said: string;
  /** They named the list ("to my watchlist"), so it is a request to save even when the name is not one Lyra knows. */
  namesList: boolean;
}

const POLITE = String.raw`(?:(?:please|pls|hey|hi|ok|okay|lyra)[,!]?\s+)*`;
const ASKING = String.raw`(?:(?:can|could|will|would)\s+(?:you|i|we)\s+(?:please\s+)?|i(?:'d|\s+would)\s+like\s+(?:you\s+)?to\s+|i\s+want\s+(?:you\s+)?to\s+)?`;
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
  return { type: listed && !/^watch/i.test(listed[2]) ? 'add_portfolio' : 'add_watchlist', said, namesList: Boolean(listed) };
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
  const capitals = word === word.toUpperCase();
  if (NOT_A_NAME.has(word.toLowerCase()) && !capitals) return null;
  const wanted = bareName(word);
  const byName = new Set(names.filter((row) => row.name && wanted && bareName(row.name) === wanted).map((row) => row.symbol));
  if (byName.size === 1) return [...byName][0];
  const upper = word.toUpperCase();
  if (names.some((row) => row.symbol === upper)) return upper;
  if (byName.size > 1) return null;
  return request.namesList && capitals && /^(?=.*[A-Z])[A-Z0-9]{1,6}(?:[.-][A-Z0-9]{1,3})?$/.test(word) ? word : null;
}

/** What a signed-out reader is told. Saving needs an account, and nothing was saved. */
export function signInToAdd(request: AddRequest, symbol: string | null): string {
  return `Sign in to add ${symbol ?? 'names'} to your ${request.type === 'add_watchlist' ? 'watchlist' : 'portfolio'}.\nNothing was added.`;
}
