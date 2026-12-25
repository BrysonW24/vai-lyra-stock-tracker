/**
 * The sample portfolio a visitor on Look around is shown (look-around-v3.html, approved 24 Dec 2026).
 *
 * The purchases are made up: nobody made them. The shares are real, and each price paid is that share's real
 * close on that day, so the page values them on today's prices, sets them against the index and counts their
 * dividends the way it does for an account. Nothing on it can disagree with a share's own page.
 *
 * Two markets and a share that fell, so every card has something to draw, and not only gains.
 * Closes read from Yahoo's daily price history on 24 Dec 2026. Every day is after NVDA's split of 10 June 2024.
 */

export interface SampleLot {
  symbol: string;
  quantity: number;
  /** The share's close on `purchaseDate`, in the currency it trades in. */
  averageBuyPrice: number;
  purchaseDate: string;
  brokerageFee: number;
}

export interface SampleSale {
  symbol: string;
  quantity: number;
  /** The share's close on `date`. */
  price: number;
  date: string;
  brokerageFee: number;
  /** The purchase the shares came from: what they cost, and the day the tax clock started. */
  bought: { price: number; date: string };
}

/** The sample's own currency, as the drawing totals it. Nobody chose it: it is the made-up owner's. */
export const SAMPLE_CURRENCY = 'AUD';

/** The names on the sample watchlist, as watchlist-v3.html has them. Real shares, each at Lyra's own price and score. */
export const SAMPLE_WATCH: readonly string[] = ['MSFT', 'CRWD', 'ADBE'];

export const SAMPLE_LOTS: readonly SampleLot[] = [
  { symbol: 'CBA.AX', quantity: 120, averageBuyPrice: 117.36, purchaseDate: '2024-03-01', brokerageFee: 19.95 },
  { symbol: 'CSL.AX', quantity: 40, averageBuyPrice: 301.12, purchaseDate: '2024-08-15', brokerageFee: 19.95 },
  { symbol: 'NVDA', quantity: 80, averageBuyPrice: 136.05, purchaseDate: '2024-11-04', brokerageFee: 9.5 },
  { symbol: 'BHP.AX', quantity: 400, averageBuyPrice: 39.78, purchaseDate: '2025-01-15', brokerageFee: 29.95 },
];

/** Shares no longer in the lots above: 60 CBA.AX were bought on the same day as the 120 still held. */
export const SAMPLE_SALES: readonly SampleSale[] = [
  { symbol: 'CBA.AX', quantity: 60, price: 171.91, date: '2026-03-04', brokerageFee: 19.95, bought: { price: 117.36, date: '2024-03-01' } },
];
