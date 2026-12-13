/**
 * The penny-stock screen: a share priced under US$5, whatever the company is worth (founder,
 * 13 Dec 2026: its own tick, separate from micro). A price in a currency we hold no rate for is not
 * screened at all - never guessed. A preference decides what Lyra reports on, never what to do.
 */
import choices from '../../../contracts/preferences/choices.json';
import { YAHOO_SUFFIXES } from '@/lib/world/fetch';

export const PENNY_UNDER_USD = choices.priceTicks[0]!.priceUnderUsd;

/** US dollars per one unit of a currency, as the reference route reads it. */
export type PennyRates = { AUD?: number };

/** The share price in US dollars: a US listing as it is, an ASX one at the day's rate, else null. */
export function priceUsd(symbol: string, price: number | null | undefined, rates: PennyRates = {}): number | null {
  if (typeof price !== 'number' || !Number.isFinite(price) || price <= 0) return null;
  const dot = symbol.lastIndexOf('.');
  const suffix = dot < 0 ? '' : symbol.slice(dot + 1).toUpperCase();
  // No dot, or a US share class such as BRK.B.
  if (!suffix || !YAHOO_SUFFIXES.has(suffix)) return price;
  return suffix === 'AX' && rates.AUD && rates.AUD > 0 ? price * rates.AUD : null;
}

export function isPennyPrice(symbol: string, price: number | null | undefined, rates: PennyRates = {}): boolean {
  const usd = priceUsd(symbol, price, rates);
  return usd !== null && usd < PENNY_UNDER_USD;
}
