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

/*
 * A name from the reader's own book or watchlist never goes in an address: addresses are kept in history and
 * logs (Lyra-comms, 24 Dec). It travels on the device, in this tab's session storage, and is read once. The
 * address only says the page was opened from an offer.
 */
const KEY = 'lyra-paper-bot-offer';
const FROM = 'offer';
const OFFER_EVENT = 'lyra:paper-bot-offer';

export interface PaperBotOffer {
  symbol: string;
  quantity?: number;
  /** The reader holds or watches this name. When it is not known, say true: the name then stays off the address. */
  fromReadersBook: boolean;
}

/** The address an offer opens. It names the company only when the name is not from the reader's own book. */
export function paperBotOfferHref({ symbol, quantity, fromReadersBook }: PaperBotOffer): string {
  if (!fromReadersBook) return paperBotHref(symbol, quantity);
  return tickerFrom(symbol) ? `/paper-bot?from=${FROM}` : '/paper-bot';
}

/** Whether the address says the page was opened from an offer whose name is kept on this device. */
export function paperBotOpenedFromOffer(params: { from?: AddressValue } | null | undefined): boolean {
  return params?.from === FROM;
}

function store(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Called as an offer is pressed. A name from the reader's book is kept on this device for the page that opens
 * next, and a Paper Bot already on screen is told at once, since following a link to it does not open it again.
 */
export function sendPaperBotOffer(offer: PaperBotOffer): void {
  const start = readPaperBotStart({ symbol: offer.symbol, quantity: offer.quantity === undefined ? undefined : String(offer.quantity) });
  if (!start || typeof window === 'undefined') return;
  try {
    if (offer.fromReadersBook) store()?.setItem(KEY, JSON.stringify(start));
  } catch {
    // Storage full or off: the page opens as it always has.
  }
  window.dispatchEvent(new CustomEvent<PaperBotStart>(OFFER_EVENT, { detail: start }));
}

/** Take the kept offer, once: it is removed as it is read. Null when there is none or it does not hold up. */
export function takePaperBotOffer(): PaperBotStart | null {
  try {
    const raw = store()?.getItem(KEY);
    store()?.removeItem(KEY);
    if (!raw) return null;
    const kept = JSON.parse(raw) as { symbol?: unknown; quantity?: unknown } | null;
    if (typeof kept?.symbol !== 'string') return null;
    return readPaperBotStart({ symbol: kept.symbol, quantity: String(kept.quantity) });
  } catch {
    return null;
  }
}

/** Hear offers pressed while the Paper Bot is on screen. Returns the way to stop. */
export function onPaperBotOffer(hear: (start: PaperBotStart) => void): () => void {
  const listen = (event: Event) => {
    // It is on screen now, so nothing is left kept for a later visit.
    takePaperBotOffer();
    hear((event as CustomEvent<PaperBotStart>).detail);
  };
  window.addEventListener(OFFER_EVENT, listen);
  return () => window.removeEventListener(OFFER_EVENT, listen);
}
