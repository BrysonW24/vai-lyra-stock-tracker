/**
 * "Index fund or stocks": what the reader's own companies made, against the same money put in an index fund on the
 * same days and taken out on the same days. Shares since sold are counted. Pure.
 *
 * The sum is `trueReturnIn`'s, so it cannot disagree with Portfolio's return: this only chooses which purchases go in.
 * An index fund the reader holds is not one of their picks, so it has a row of its own. A fund that is not known to
 * follow an index, and a code nothing is known about, are in neither row and are given by name for the screen to say.
 *
 * Only `yoursPct` and `indexPct` of ONE row are like for like. The two rows cover different purchase days, so one
 * row's return is never set against the other's.
 */
import { holdingKind, type HoldingKind } from '@/lib/market/holding-kind';
import type { IndexSeries } from '@/lib/portfolio-frame';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import { trueReturnIn, type Parcels, type ReturnCurrency, type ReturnMarket, type TrueReturn } from '@/lib/true-return/true-return';

export interface KindReturn {
  /** Every name of this kind, held or sold, whether or not it could be counted. Empty: the reader has none. */
  names: string[];
  /** Null when none of them could be counted, or the index or a needed exchange rate was not read. Its `leftOut` names what is missing from it. */
  row: TrueReturn | null;
}

export interface IndexOrStocks {
  stocks: KindReturn;
  indexFunds: KindReturn;
  /** Funds not known to follow an index: in neither row. */
  otherFunds: string[];
  /** Codes that may be a company or a fund: in neither row, and never guessed. */
  unknown: string[];
}

interface Input {
  /** `parcelsOf` the holdings and the saved sales. */
  book: Parcels;
  /** The currency Portfolio's return is in. */
  currency: ReturnCurrency;
  market: ReturnMarket;
  /** For the names held and the names sold. Null when not read: only the funds on the list are then known. */
  actions: ActionsBySymbol | null;
  /** Australian dollars for one US dollar, day by day. Needed only for a book in both. */
  audPerUsd: IndexSeries | null;
}

export function indexOrStocks({ book, currency, market, actions, audPerUsd }: Input): IndexOrStocks {
  const kinds = new Map<string, HoldingKind>();
  for (const { symbol } of [...book.parcels, ...book.leftOut]) if (!kinds.has(symbol)) kinds.set(symbol, holdingKind(symbol, actions));
  const names = (kind: HoldingKind) => [...kinds].flatMap(([symbol, its]) => (its === kind ? [symbol] : [])).sort();
  const returnOf = (kind: HoldingKind): KindReturn => {
    const mine = ({ symbol }: { symbol: string }) => kinds.get(symbol) === kind;
    return { names: names(kind), row: trueReturnIn({ parcels: book.parcels.filter(mine), leftOut: book.leftOut.filter(mine) }, currency, market, actions, audPerUsd) };
  };
  return { stocks: returnOf('company'), indexFunds: returnOf('index-fund'), otherFunds: names('other-fund'), unknown: names('unknown') };
}
