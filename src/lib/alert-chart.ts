/**
 * What the alerts sheet draws over a name's prices (v3 review, around the core, 5): the lines whose alerts are really
 * sent, and the prices where the next one fires. Figures only: `AlertChart` draws them.
 */
import type { AlertArea, PriceLevel } from '@/components/ScreenKitPrice';
import { pricePaid } from '@/components/tickers/price-paid';
import type { PortfolioHolding } from '@/types/scanner';

/** A price has room for this many letters in the chart's margin: about 50px, and "US$97.50" needs more. */
const PRICE_LETTERS = 7;
/** A line this share of the price away still fits on the chart, however little the price itself has moved. */
const ROOM = 0.12;

export interface AlertLines {
  /** Lines on the chart, by name. */
  levels: Exclude<PriceLevel, number>[];
  /** Where the next alert fires. One a side at most, so no part is shaded twice. */
  alerts: AlertArea[];
  /** Alerts too far from the price to draw without flattening it. */
  off: { name: string; price: number }[];
  low: number;
  high: number;
}

export function alertLines({ closes, startName, startPrice, steps, level, money }: {
  /** The closes drawn, oldest first. */
  closes: number[];
  startName: string;
  /** What moves are measured from. Without it no move can be drawn. */
  startPrice?: number;
  /** Signed move sizes that send an alert. */
  steps: readonly number[];
  /** The reader's own level, when crossing it sends an alert. */
  level: number | null;
  money: (price: number) => string;
}): AlertLines {
  const last = closes[closes.length - 1]!;
  const start = startPrice !== undefined && startPrice > 0 ? startPrice : null;
  const edges: { name: string; price: number; side: AlertArea['side'] }[] = [];
  if (start !== null) {
    // A step the price is already past is not what the reader hears next, so each side shows the next one alone.
    const move = ((last - start) / start) * 100;
    const up = steps.filter((step) => step > 0 && step > move);
    const down = steps.filter((step) => step < 0 && step < move);
    if (up.length > 0) edges.push({ name: `+${Math.min(...up)}%`, price: start * (1 + Math.min(...up) / 100), side: 'above' });
    if (down.length > 0) edges.push({ name: `${Math.max(...down)}%`, price: start * (1 + Math.max(...down) / 100), side: 'below' });
  }
  if (level !== null) {
    // A level sends when the price crosses it either way, so the shaded side is the one the price is not on.
    const words = money(level).replace(/\.00$/, '');
    edges.push({ name: words.length > PRICE_LETTERS ? 'Level' : words, price: level, side: last < level ? 'above' : 'below' });
  }

  const floor = Math.min(...closes);
  const top = Math.max(...closes);
  const reach = Math.max((top - floor) * 1.1, top * ROOM);
  const fits = (price: number) => price >= floor - reach && price <= top + reach;
  const near = edges.filter(({ price }) => fits(price));
  const levels = near.map(({ name, price }) => ({ name, price }));
  if (start !== null && fits(start)) levels.push({ name: startName, price: start });
  const above = near.filter(({ side }) => side === 'above').map(({ price }) => price);
  const below = near.filter(({ side }) => side === 'below').map(({ price }) => price);
  const alerts: AlertArea[] = [
    ...(above.length > 0 ? [{ side: 'above' as const, price: Math.min(...above) }] : []),
    ...(below.length > 0 ? [{ side: 'below' as const, price: Math.max(...below) }] : []),
  ];
  const drawn = [...closes, ...levels.map(({ price }) => price)];
  return { levels, alerts, off: edges.filter(({ price }) => !fits(price)).map(({ name, price }) => ({ name, price })), low: Math.min(...drawn), high: Math.max(...drawn) };
}

/** What a holding's moves are measured from: the price paid a share with brokerage in it, as the scanner has it (cost_base). */
export function movesFrom(holdings: readonly PortfolioHolding[], symbol: string, currency: string): number | undefined {
  const paid = pricePaid(holdings, symbol, currency);
  if (paid === null) return undefined;
  const lots = holdings.filter((lot) => lot.symbol === symbol && lot.retired !== true);
  const shares = lots.reduce((sum, lot) => sum + lot.quantity, 0);
  return paid + lots.reduce((sum, lot) => sum + (lot.brokerageFee ?? 0), 0) / shares;
}
