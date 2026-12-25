/**
 * The practice account's money. A share is bought and sold in its own currency, and that is how its
 * price and profit are stored. The account is kept in one currency, so a share's value is turned into
 * that one at a dated rate before anything is added up.
 */
import { cached } from '@/lib/cache';
import { currencyCostFor } from '@/lib/edge/costs';
import { fxRate, tradingCurrency, type FxRate } from '@/lib/fx';
import { changesMoney } from '@/lib/symbols';
import type { PaperAccountSummary } from './paper-account-store';

/**
 * What changing money costs on one side of a practice trade, in the share's own currency. 0 when the share is in
 * the account's. Null when either currency is not known: nothing is charged, and the screen says so.
 */
export function currencyCostOn(notional: number, symbol: string, accountCurrency: string | null | undefined): number | null {
  const changes = changesMoney(tradingCurrency(symbol), accountCurrency?.toUpperCase());
  return changes === null ? null : currencyCostFor(notional, changes);
}

/** How much of a holding or a sale was bought before practice trades paid the currency cost. That part never pays it. */
export type BeforeCurrencyCost = 'all' | 'some';

/** A trade kept since practice trades paid the currency cost has the amount beside it, even when it is 0. */
export const paysCurrencyCost = (row: { risk_snapshot?: unknown }) =>
  typeof (row.risk_snapshot as { currency_cost?: unknown } | null | undefined)?.currency_cost === 'number';

/** Which of these buys of one share left out a currency cost they would pay today. Undefined: none did. */
export function beforeCurrencyCost(symbol: string, rows: Array<{ risk_snapshot?: unknown }>, accountCurrency: string): BeforeCurrencyCost | undefined {
  if (!changesMoney(tradingCurrency(symbol), accountCurrency.toUpperCase())) return undefined;
  const older = rows.filter((row) => !paysCurrencyCost(row)).length;
  return older === 0 ? undefined : older === rows.length ? 'all' : 'some';
}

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
  /** The currency the account is kept in. Null when it names none: `currency` is then only how its cash is written. */
  accountCurrency: string | null;
  /** The account's currency for one unit of the share's own. */
  perUnit: number;
  /** False when `equity` is not the whole account: a holding or sale with no rate, one with no price, or no named currency. */
  valueKnown: boolean;
}

/** Null when Lyra has no rate for the share, so its cost cannot be set against the account's cash. */
export async function practiceRoom(summary: PaperAccountSummary, symbol: string): Promise<PracticeRoom | null> {
  // An account with no named currency adds currencies together as they are (paper-account-store.ts).
  const perUnit = summary.currency ? (await paperRates([symbol], summary.currency)).perUnit(symbol) : 1;
  if (perUnit === null) return null;
  const holding = summary.positions.find((position) => position.symbol === symbol && !position.notCounted);
  const valueKnown = Boolean(summary.currency) && !summary.notCounted?.length && !summary.positions.some((position) => position.priceMissing);
  return { cash: summary.equity - summary.marketValue, equity: summary.equity, held: holding?.marketValue ?? 0, currency: summary.currency ?? 'USD', accountCurrency: summary.currency ?? null, perUnit, valueKnown };
}

/** How much of the account this share would be after a buy, in percent, counting what is held. Null when the account's value is not known. */
export const shareOfAccount = (room: PracticeRoom, notional: number): number | null =>
  room.valueKnown && room.equity > 0 ? ((room.held + notional * room.perUnit) / room.equity) * 100 : null;

interface Costed {
  notional: number;
  simulatedFee: number;
  currencyCost: number | null;
}

/** What a buy takes from the account, brokerage and currency cost included, in the account's currency. */
export const costIn = (room: PracticeRoom, fill: Costed) => (fill.notional + fill.simulatedFee + (fill.currencyCost ?? 0)) * room.perUnit;

/** To the cent, so a buy of exactly what is left goes through. */
export const isOverCash = (room: PracticeRoom, fill: Costed) => costIn(room, fill) - room.cash >= 0.005;
