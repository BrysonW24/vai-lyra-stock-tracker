/**
 * An account's sales recorded in Ask, as the shared sum (`everySale`) reads a trade. Pure, and nothing saved is changed.
 *
 * Each sale's row has the holding as it stood just before it (migration 149): shares, average price, buying fee and first
 * purchase day. A sale moves neither the average nor the day, so the shares sold cost that average.
 *
 * The buying fee needs care. A part sale leaves all of it on the shares kept, so every later row has the whole fee too.
 * Here each sale takes its part of what earlier sales of that holding have not taken, and `feesSold` says how much is
 * gone, so the shares still held are counted with the rest (`feeSoldOf`). Sold and held then add up to what was paid.
 */
import type { LocalHolding } from '@/lib/local-portfolio';
import type { LocalTradeLog } from '@/lib/local-trades';

type Stored = number | string | null;
/** The columns that can come back as text. None can be empty: a sale with no fee typed is saved with 0 (migration 149). */
type Amounts = 'notional_value' | 'quantity_delta' | 'fill_price' | 'cash_delta' | 'fee';
/** One applied sale in `user_trade_logs`. */
export type AccountSaleRow = Omit<LocalTradeLog, Amounts> & Record<Amounts, number | string> & {
  /** The holding's row. Null once that row is gone. */
  portfolio_position_id?: string | null;
  previous_quantity?: Stored;
  previous_average_buy_price?: Stored;
  previous_brokerage_fee?: Stored;
  previous_purchase_date?: string | null;
};

export interface FeeSold {
  /** The part of the buying fee that went with the shares sold. */
  taken: number;
  /** The fee the holding had saved at the last of those sales. */
  whole: number;
}

const TINY = 1e-6;
const round = (value: number) => Math.round(value * 1e6) / 1e6;
/** Null when nothing is saved, which is not the same as a saved 0. */
const amount = (value: Stored | undefined) => (value === null || value === undefined ? null : Number(value));
/** A saved fee that is smaller than before was typed again since, for the shares then held, so nothing is owed from it. */
const stillTaken = (fee: number, sold: FeeSold) => (fee < sold.whole - TINY ? 0 : Math.min(sold.taken, fee));

/** Every applied sale of the account, whatever its day: a later sale's part of the fee depends on the ones before it. */
export function accountSales(rows: readonly AccountSaleRow[]): { logs: LocalTradeLog[]; feesSold: Record<string, FeeSold> } {
  const holdings = new Map<string, FeeSold>();
  const feesSold: Record<string, FeeSold> = {};
  const logs = [...rows].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)).map((row): LocalTradeLog => {
    const { portfolio_position_id: position = null, previous_quantity, previous_average_buy_price, previous_brokerage_fee, previous_purchase_date, ...rest } = row;
    const log: LocalTradeLog = {
      ...rest, notional_value: Number(row.notional_value), quantity_delta: Number(row.quantity_delta), fill_price: Number(row.fill_price), cash_delta: Number(row.cash_delta), fee: Number(row.fee),
    };
    const quantity = amount(previous_quantity) ?? 0;
    const shares = Math.abs(log.quantity_delta);
    const left = round(quantity - shares);
    // Nothing says what it came off, so it is left out by name.
    if (!(quantity > 0) || left < 0) return log;

    const fee = amount(previous_brokerage_fee);
    const key = position ?? `gone ${row.symbol}`;
    const before = holdings.get(key) ?? { taken: 0, whole: 0 };
    const taken = fee === null ? 0 : stillTaken(fee, before);
    const owing = fee === null ? 0 : fee - taken;
    const part = left > 0 ? owing * (shares / quantity) : owing;
    if (left > 0 && fee !== null) {
      holdings.set(key, { taken: taken + part, whole: fee });
      if (position) feesSold[position] = { taken: taken + part, whole: fee };
    } else if (left === 0) {
      holdings.delete(key);
      if (position) delete feesSold[position];
    }
    const holding: LocalHolding = {
      symbol: row.symbol, quantity,
      // With no buying fee saved, what the shares cost is not known either. It is left out as having no cost, not counted as free.
      averageBuyPrice: fee === null ? 0 : (amount(previous_average_buy_price) ?? 0),
      brokerageFee: owing,
      ...(previous_purchase_date ? { purchaseDate: previous_purchase_date } : {}),
    };
    return { ...log, holding_before: holding, holding_after: left > 0 ? { ...holding, quantity: left, brokerageFee: owing - part } : null };
  });
  return { logs, feesSold };
}

/** The part of a holding's saved buying fee already counted with shares sold from it. */
export function feeSoldOf(holding: { id?: string | null; brokerageFee?: number | null }, feesSold: Record<string, FeeSold> | undefined): number {
  const sold = holding.id ? feesSold?.[holding.id] : undefined;
  return sold ? stillTaken(holding.brokerageFee ?? 0, sold) : 0;
}
