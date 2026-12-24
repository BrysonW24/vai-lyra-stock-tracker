/**
 * The practice account's money. A share is bought and sold in its own currency, and that is how its
 * price and profit are stored. The account is kept in one currency, so a share's value is turned into
 * that one at a dated rate before anything is added up.
 */
import { cached } from '@/lib/cache';
import { fxRate, tradingCurrency, type FxRate } from '@/lib/fx';
import type { PaperAccountSummary } from './paper-account-store';

export interface PaperRates {
  /** The account's currency for one unit of the share's own. Null: Lyra has no rate for it, so it is in no total. */
  perUnit: (symbol: string) => number | null;
  /** The rates used, each with its trading day. Empty when every share is in the account's own currency. */
  used: FxRate[];
}

/** The rates for these shares into the account's currency. A rate is only looked up when a share needs it. */
export async function paperRates(symbols: string[], into: string): Promise<PaperRates> {
  const needed = [...new Set(symbols.map(tradingCurrency))].filter((currency) => currency !== null && currency !== into) as string[];
  const read = await Promise.all(needed.map((from) => cached(`fx:${from}-${into}`, 3600, () => fxRate(from, into)).catch(() => null)));
  return ratesFrom(read.filter((rate): rate is FxRate => rate !== null), into);
}

export function ratesFrom(used: FxRate[], into: string): PaperRates {
  return {
    perUnit: (symbol) => {
      const currency = tradingCurrency(symbol);
      if (currency === null) return null;
      return currency === into ? 1 : (used.find((rate) => rate.from === currency)?.rate ?? null);
    },
    used,
  };
}

/** What a practice account has to buy one share with. Every amount is in the account's own currency. */
export interface PracticeRoom {
  /** Cash left. A holding with no rate is in no total here either, so then this is the most it could be. */
  cash: number;
  equity: number;
  /** What it already holds of this share. */
  held: number;
  currency: string;
  /** The account's currency for one unit of the share's own. */
  perUnit: number;
}

/** Null when Lyra has no rate for the share, so its cost cannot be set against the account's cash. */
export async function practiceRoom(summary: PaperAccountSummary, symbol: string): Promise<PracticeRoom | null> {
  // An account with no named currency adds currencies together as they are (paper-account-store.ts).
  const perUnit = summary.currency ? (await paperRates([symbol], summary.currency)).perUnit(symbol) : 1;
  if (perUnit === null) return null;
  const holding = summary.positions.find((position) => position.symbol === symbol && !position.notCounted);
  return { cash: summary.equity - summary.marketValue, equity: summary.equity, held: holding?.marketValue ?? 0, currency: summary.currency ?? 'USD', perUnit };
}

/** What a buy takes from the account, fee included, in the account's currency. */
export const costIn = (room: PracticeRoom, fill: { notional: number; simulatedFee: number }) => (fill.notional + fill.simulatedFee) * room.perUnit;

/** To the cent, so a buy of exactly what is left goes through. */
export const isOverCash = (room: PracticeRoom, fill: { notional: number; simulatedFee: number }) => costIn(room, fill) - room.cash >= 0.005;
