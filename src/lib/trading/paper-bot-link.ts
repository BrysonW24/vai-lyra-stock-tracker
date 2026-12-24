/**
 * The one link that opens the Paper Bot on a name. Whoever offers "try this with pretend money" builds
 * its address here, and the Paper Bot page reads it here, so the two ends cannot drift apart.
 *
 * It only fills the draft: the form opens with the name and the number of shares, and nothing is
 * proposed, approved or filled until the person presses each of those themselves.
 */

/** The most shares an address may put in the draft. The form itself still takes any whole number typed in. */
export const PAPER_BOT_MAX_SHARES = 10_000;
/** The draft's shares when an address names a company and gives no usable number. */
export const PAPER_BOT_DEFAULT_SHARES = 10;

/** A ticker's shape, not proof it exists: NVDA, BRK.B, CBA.AX, BF-B, 3IN.L. The page looks the name up after. */
const TICKER_SHAPE = /^[A-Z0-9][A-Z0-9.-]{0,11}$/;
const WHOLE_NUMBER = /^[0-9]{1,6}$/;

export interface PaperBotStart {
  symbol: string;
  quantity: number;
}

type AddressValue = string | string[] | undefined;

function tickerFrom(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const symbol = value.trim().toUpperCase();
  return TICKER_SHAPE.test(symbol) ? symbol : null;
}

function sharesFrom(value: unknown): number | null {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!WHOLE_NUMBER.test(text)) return null;
  const shares = Number(text);
  return shares >= 1 && shares <= PAPER_BOT_MAX_SHARES ? shares : null;
}

/**
 * The address that opens the Paper Bot's draft on this company. A name that is not a ticker's shape gives
 * the plain page; shares that are not a whole number from 1 to the cap are left off, and the page uses 10.
 */
export function paperBotHref(symbol: string, quantity?: number): string {
  const name = tickerFrom(symbol);
  if (!name) return '/paper-bot';
  const shares = sharesFrom(quantity);
  return `/paper-bot?symbol=${encodeURIComponent(name)}${shares === null ? '' : `&quantity=${shares}`}`;
}

/**
 * What the Paper Bot page starts its draft with, read from its address. Null when the address names no
 * company (or a name given twice, or not a ticker's shape): the page then opens as it always has.
 */
export function readPaperBotStart(params: { symbol?: AddressValue; quantity?: AddressValue } | null | undefined): PaperBotStart | null {
  const symbol = tickerFrom(params?.symbol);
  if (!symbol) return null;
  return { symbol, quantity: sharesFrom(params?.quantity) ?? PAPER_BOT_DEFAULT_SHARES };
}
