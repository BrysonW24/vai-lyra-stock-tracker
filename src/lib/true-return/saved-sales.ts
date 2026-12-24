/**
 * The sales a person's imports saved, as they are listed and removed: whole sales, though `sold_lots` keeps one row
 * for each purchase a sale used. Pure. Price and brokerage are not kept, so they are worked out from what is.
 */
import { bySale, type StoredLot } from '@/lib/true-return/sold-lots';

export type SavedLot = StoredLot & { savedAt: string };

export interface SavedSale {
  /** One of its rows. The server finds the others, so a sale is never removed in part. */
  id: string;
  symbol: string;
  currency: string;
  shares: number;
  /** For one share. Null when it cannot be read back. */
  price: number | null;
  /** Null when there was none, or when it cannot be told exactly. */
  brokerage: number | null;
  /** YYYY-MM-DD. */
  soldOn: string;
  /** When it was saved, to the microsecond: every sale saved with one press of Save has the same one. */
  savedAt: string;
  broker: string | null;
}

const BROKERS: Record<string, string> = { commsec: 'CommSec', stake: 'Stake', ibkr: 'Interactive Brokers' };
const sum = (lots: SavedLot[], of: (lot: SavedLot) => number) => Math.round(lots.reduce((total, lot) => total + of(lot), 0) * 1e6) / 1e6;

/** What the sale's fingerprint says: "day|share|sell|count|price|which of the equal ones". */
function priceOf(fingerprint: string): number | null {
  const parts = fingerprint.split('|');
  const price = Number(parts[4]);
  return parts.length === 6 && parts[4] !== '' && Number.isFinite(price) && price > 0 ? price : null;
}

/**
 * What the sale would have brought in at its price, less what it did. The price is kept to four places, so on many
 * shares at a longer price the difference is part rounding: unless it is too small to matter, only an amount in whole cents is believed.
 */
function brokerageOf(shares: number, price: number | null, proceeds: number): number | null {
  if (price === null) return null;
  const fee = shares * price - proceeds;
  const exact = shares * 0.00005 < 0.005 || Math.abs(fee * 100 - Math.round(fee * 100)) < 0.01;
  return exact && fee >= 0.005 ? Math.round(fee * 100) / 100 : null;
}

/** Every saved sale, newest first. */
export function savedSales(lots: SavedLot[]): SavedSale[] {
  return bySale(lots)
    .map((pieces) => {
      const [first] = pieces;
      const shares = sum(pieces, ({ quantity }) => quantity);
      const price = priceOf(first.fingerprint);
      return {
        id: first.id,
        symbol: first.symbol,
        currency: first.currency,
        shares,
        price,
        brokerage: brokerageOf(shares, price, sum(pieces, ({ proceeds }) => proceeds)),
        soldOn: first.soldOn,
        savedAt: first.savedAt,
        broker: BROKERS[first.tradeNumber?.split(':')[0] ?? ''] ?? null,
      };
    })
    .sort((a, b) => b.soldOn.localeCompare(a.soldOn) || b.savedAt.localeCompare(a.savedAt) || a.symbol.localeCompare(b.symbol) || a.id.localeCompare(b.id));
}

export interface SavedImport {
  savedAt: string;
  /** The brokers its trade numbers name, in words. Null when it had none. */
  brokers: string | null;
  sales: SavedSale[];
}

/** The same sales by the press of Save that added them, newest first. */
export function importsOf(sales: SavedSale[]): SavedImport[] {
  const imports = new Map<string, SavedSale[]>();
  for (const sale of sales) imports.set(sale.savedAt, [...(imports.get(sale.savedAt) ?? []), sale]);
  return [...imports]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([savedAt, from]) => {
      const brokers = [...new Set(from.flatMap(({ broker }) => broker ?? []))].sort();
      return { savedAt, brokers: brokers.length ? brokers.join(' and ') : null, sales: from };
    });
}

/** Every row of the sales these ids name, or null when one of them is no longer saved. */
export function rowsOfSales(lots: SavedLot[], ids: string[]): SavedLot[] | null {
  const wanted = new Set(ids);
  const sales = bySale(lots).filter((pieces) => pieces.some(({ id }) => wanted.has(id)));
  const rows = sales.flat();
  const found = new Set(rows.map(({ id }) => id));
  return ids.length && ids.every((id) => found.has(id)) ? rows : null;
}
