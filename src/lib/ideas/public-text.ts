/**
 * What a friend's suggestion looks like once it is public. The repository is public, so before an
 * idea becomes a GitHub issue the personal parts are taken out and the reader is shown the result.
 * This catches what has a shape (links, addresses, amounts, long numbers) and what Lyra knows is
 * theirs (the tickers they hold or watch, names Lyra knows). It cannot spot every name, which is
 * why the reader reads it first. No imports: the app and the bot use the same rules.
 */

export const IDEA_MAX_CHARS = 600;

export interface Personal {
  /** First names Lyra knows: the reader's own and others in the circle. */
  names?: string[];
  /** Tickers the reader holds or watches. */
  tickers?: string[];
  /** They also have a private way to send this (/feedback in the circle). */
  privateRoute?: boolean;
}

const escape = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function publicText(input: string, personal: Personal = {}): string {
  let text = input
    .replace(/[^\S\n]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/-{3,}|—{3,}/g, '-')
    .replace(/\b(?:https?:\/\/|www\.|t\.me\/)\S+/gi, '[link removed]')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email removed]')
    .replace(/@\w{3,}/g, '[name removed]')
    .replace(/(?:(?:A|US|AU)?[$€£]|\b(?:AUD|USD)\s?)\s?\d[\d,.]*(?:\s?(?:k|m|bn)\b)?/gi, '[amount removed]')
    .replace(/\b\d[\d,.]*\s?(?:k\b|dollars?\b|bucks\b|shares?\b|units?\b)/gi, '[amount removed]')
    .replace(/\+?\b\d(?:[ -]?\d){6,}\b/g, '[number removed]')
    .replace(/\$[A-Za-z]{1,6}(?:\.[A-Za-z]{1,3})?\b/g, '[ticker removed]');
  for (const ticker of personal.tickers ?? []) {
    if (!ticker.trim()) continue;
    // Short tickers are ordinary words (ON, IT, ALL): only the capitals count for those.
    const flags = ticker.length >= 4 ? 'gi' : 'g';
    text = text.replace(new RegExp(`(?<![\\w.])${escape(ticker.toUpperCase())}(?![\\w])`, flags), '[ticker removed]');
  }
  for (const name of personal.names ?? []) {
    if (name.trim().length < 2) continue;
    text = text.replace(new RegExp(`(?<![\\p{L}])${escape(name.trim())}(?![\\p{L}])`, 'giu'), '[name removed]');
  }
  return text.trim().slice(0, IDEA_MAX_CHARS).trim();
}

/** A first name fit to print on a public page: letters only. Empty when there is nothing usable. */
export function publicFirstName(name: string): string {
  return (name.trim().split(/\s+/)[0] ?? '').replace(/[^\p{L}'-]/gu, '').slice(0, 30);
}
