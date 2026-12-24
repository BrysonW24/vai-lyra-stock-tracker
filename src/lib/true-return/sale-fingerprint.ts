/**
 * Which sale is which, so that the same broker file read twice counts once. Pure.
 *
 * A broker's own trade number says it best, written "broker:number". When both of two sales have one, the number
 * alone decides: one broker's files can differ on the day and the price of a trade. The fingerprint is for when
 * either has none, and is made for every sale. The `sold_lots` table (migration 128) holds the two the same way.
 */

/** A whole sale as its record writes it, before it is matched to the purchases it used. */
export interface SaleFacts {
  symbol: string;
  /** YYYY-MM-DD. */
  soldOn: string;
  /** As counted on that day. */
  shares: number;
  /** For one share, before the fee. */
  price: number;
}

/** As many places as the trade log keeps, so 10 and 10.000000 are one count. */
const figure = (value: number, places: number) => String(Number(value.toFixed(places)));

/**
 * One fingerprint for each sale, in the order given: day, ticker, side, shares, price, and which of the equal ones it
 * is (1, 2, ...), because two equal sales in a day can both be real. Give it every sale of the files read together,
 * each listed once: the count starts again with each call.
 */
export function saleFingerprints(sales: SaleFacts[]): string[] {
  const seen = new Map<string, number>();
  return sales.map(({ symbol, soldOn, shares, price }) => {
    const sale = [soldOn, symbol.trim().toUpperCase(), 'sell', figure(shares, 6), figure(price, 4)].join('|');
    const nth = (seen.get(sale) ?? 0) + 1;
    seen.set(sale, nth);
    return `${sale}|${nth}`;
  });
}
