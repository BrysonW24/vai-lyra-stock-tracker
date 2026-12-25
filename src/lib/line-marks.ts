/**
 * What happened on your line (portfolio-v3.html, frames 1 and 1a): the days you bought and sold and each
 * dividend's ex-date, as marks on Portfolio's one line and as the "On your line" list under it. Pure: the card reads, the kit
 * draws.
 *
 * A mark needs a known day. A holding with no purchase date is named and gets none. Sales are the account's saved
 * sales as `readSales` gives them, one for each whole sale, so a sale is drawn once.
 */
import type { ChartPin } from '@/components/ScreenKitCharts';
import { formatSharePrice, formatShares } from '@/lib/format';
import { nameList } from '@/lib/portfolio-first-card';
import { currencyOf, hasCost } from '@/lib/portfolio-totals';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { SalesRead } from '@/lib/saved-sales-client';
import { dayWords } from '@/lib/track-record';
import type { PortfolioHolding } from '@/types/scanner';

/**
 * How near two marks may sit, as a share of the line: a mark's press area is 44px and the plot is about 206px wide on
 * the narrowest phone. Nearer than this one press would open the wrong mark, so the chart draws one of the two.
 */
const TOO_CLOSE = 44 / 206;
/** A long weekend: a US trade on a Friday is a Saturday in Sydney, and the next close can be four days on. */
const WEEKEND_DAYS = 4;

export interface LineEvent {
  kind: 'buy' | 'sell' | 'dividend';
  symbol: string;
  /** YYYY-MM-DD, the day it happened. */
  day: string;
  /** The row: "Sold 10 CSL.AX", then "4 Mar 2026 · A$262.40 each". */
  title: string;
  second: string;
  /** The same, as the mark's label on the chart: "Sold · 4 Mar 2026", then "10 CSL.AX at A$262.40". */
  pin: { title: string; detail: string };
  /** Its place in the line's days, or null where your line has no figure that day. */
  at: number | null;
}

export interface OnYourLine {
  /** Everything inside the line's days, the newest first. */
  events: LineEvent[];
  /** The marks with room on the chart: buys and sales first, then dividends, the newest first. */
  pins: ChartPin[];
  /** What the list leaves out or cannot say, one sentence each. */
  notes: string[];
}

interface Input {
  holdings: PortfolioHolding[];
  /** Null when there is no account to keep sales in. */
  sales: SalesRead | null;
  /** Null when the dividends could not be read. */
  actions: ActionsBySymbol | null;
  line: { dates: string[]; own: Array<number | null> };
}

const day = (value: string) => value.slice(0, 10);

/** The line's last day on or before this one, as the line itself starts a purchase made on a day nothing traded. */
function placeOf(when: string, { dates, own }: Input['line']): number | null {
  if (when > dates[dates.length - 1]!) return null;
  let place = 0;
  while (place + 1 < dates.length && dates[place + 1]! <= when) place++;
  return Number.isFinite(own[place] ?? Number.NaN) ? place : null;
}

/**
 * A purchase's place. A first purchase dated on a day nothing traded is before the line's first figure, which it is the
 * reason for, so it sits on that figure.
 */
function placeOfBuy(when: string, line: Input['line']): number | null {
  const place = placeOf(when, line);
  if (place !== null) return place;
  const next = line.dates.findIndex((date, at) => date >= when && Number.isFinite(line.own[at] ?? Number.NaN));
  return next >= 0 && (Date.parse(line.dates[next]!) - Date.parse(when)) / 86_400_000 <= WEEKEND_DAYS ? next : null;
}

/** One mark for a stock on a day, however many purchases of it are saved for that day. */
function buys(holdings: PortfolioHolding[], line: Input['line']): LineEvent[] {
  const together = new Map<string, PortfolioHolding[]>();
  for (const holding of holdings) {
    if (!holding.purchaseDate) continue;
    const key = `${holding.symbol}|${day(holding.purchaseDate)}`;
    together.set(key, [...(together.get(key) ?? []), holding]);
  }
  return [...together.values()].map((lots): LineEvent => {
    const first = lots[0]!;
    const symbol = first.symbol;
    const when = day(first.purchaseDate!);
    const words = (count: string, price: string): Pick<LineEvent, 'second' | 'pin'> => ({
      second: `${dayWords(when)} · ${count}, ${price}`,
      pin: { title: `Bought · ${dayWords(when)}`, detail: `${symbol}, ${count}, ${price}` },
    });
    const shares = lots.reduce((sum, lot) => sum + lot.quantity, 0);
    // A split not checked leaves the count and the price in doubt, so neither is given.
    const said = lots.some((lot) => lot.splitCheck) ? words('share count not checked', 'a split may have changed it')
      // What is saved is what is still held: part of this purchase may have been sold since, so it never says "Bought 20".
      : words(
        `${formatShares(shares)} still held${lots.some((lot) => lot.splitNote) ? " in today's shares" : ''}`,
        lots.every(hasCost)
          ? `${formatSharePrice(lots.reduce((sum, lot) => sum + lot.quantity * lot.averagePrice, 0) / shares, currencyOf(first))} each${lots.length > 1 ? ' on average' : ''}`
          : 'no cost saved',
      );
    return { kind: 'buy', symbol, day: when, title: `Bought ${symbol}`, ...said, at: placeOfBuy(when, line) };
  });
}

function sold(sales: SalesRead | null, line: Input['line']): LineEvent[] {
  if (sales?.state !== 'ready') return [];
  return sales.sales.map((sale): LineEvent => {
    const when = day(sale.soldOn);
    const shares = formatShares(sale.shares);
    const price = sale.price === null ? null : formatSharePrice(sale.price, sale.currency);
    return {
      kind: 'sell',
      symbol: sale.symbol,
      day: when,
      title: `Sold ${shares} ${sale.symbol}`,
      second: `${dayWords(when)} · ${price ? `${price} each` : 'price not saved'}`,
      pin: { title: `Sold · ${dayWords(when)}`, detail: `${shares} ${sale.symbol}${price ? ` at ${price}` : ', price not saved'}` },
      at: placeOf(when, line),
    };
  });
}

/**
 * Each dividend on its ex-date, the only day the source gives: the money comes later, so nothing here says it was paid.
 * A share bought on the ex-date itself does not get that dividend, the rule the card's own figure uses.
 */
function dividends(holdings: PortfolioHolding[], actions: ActionsBySymbol | null, line: Input['line']): { found: LineEvent[]; unread: string[]; doubted: string[]; partly: string[] } {
  const found: LineEvent[] = [];
  const doubted: string[] = [];
  /** Names with shares that have no purchase date, so a dividend here is on some of them. */
  const partly: string[] = [];
  const unread: string[] = [];
  const dated = holdings.filter((holding) => holding.purchaseDate);
  for (const symbol of new Set(dated.map((holding) => holding.symbol))) {
    const lots = dated.filter((holding) => holding.symbol === symbol);
    const known = actions?.[symbol];
    if (!known || (known.dividends.length > 0 && known.currency !== currencyOf(lots[0]!))) {
      unread.push(symbol);
      continue;
    }
    if (lots.some((lot) => lot.splitCheck)) {
      doubted.push(symbol);
      continue;
    }
    if (holdings.some((holding) => holding.symbol === symbol && !holding.purchaseDate)) partly.push(symbol);
    for (const { exDate, amount } of known.dividends) {
      const shares = lots.reduce((sum, lot) => (exDate > day(lot.purchaseDate!) ? sum + lot.quantity : sum), 0);
      // The source can carry one that is still ahead.
      if (shares <= 0 || exDate > line.dates[line.dates.length - 1]!) continue;
      const got = `${formatSharePrice(amount * shares, currencyOf(lots[0]!))} on ${formatShares(shares)} share${shares === 1 ? '' : 's'}`;
      found.push({
        kind: 'dividend',
        symbol,
        day: exDate,
        title: `${symbol} dividend`,
        second: `Ex-date ${dayWords(exDate)} · ${got}`,
        pin: { title: `Dividend · ex-date ${dayWords(exDate)}`, detail: `${symbol}, ${got}` },
        at: placeOf(exDate, line),
      });
    }
  }
  return { found, unread, doubted, partly };
}

const ORDER: Record<LineEvent['kind'], number> = { sell: 0, buy: 1, dividend: 2 };

export function onYourLine({ holdings, sales, actions, line }: Input): OnYourLine {
  const { found, unread, doubted, partly } = dividends(holdings, actions, line);
  const events = [...sold(sales, line), ...buys(holdings, line), ...found]
    .filter((event) => event.day >= line.dates[0]!)
    .sort((a, b) => b.day.localeCompare(a.day) || ORDER[a.kind] - ORDER[b.kind] || a.symbol.localeCompare(b.symbol));

  const drawn: LineEvent[] = [];
  const away = (a: LineEvent, b: LineEvent) => Math.abs(a.at! - b.at!) / (line.dates.length - 1);
  const placed = events.filter((event) => event.at !== null);
  for (const event of [...placed.filter(({ kind }) => kind !== 'dividend'), ...placed.filter(({ kind }) => kind === 'dividend')]) {
    if (drawn.every((other) => away(event, other) >= TOO_CLOSE)) drawn.push(event);
  }
  // In date order, so the keyboard walks the line from left to right.
  const pins = drawn.sort((a, b) => a.at! - b.at!).map(({ kind, at, pin }): ChartPin => ({ kind, at: at!, ...pin }));

  const dated = new Set(holdings.filter((holding) => holding.purchaseDate).map((holding) => holding.symbol));
  const undated = [...new Set(holdings.filter((holding) => !holding.purchaseDate).map(({ symbol }) => (dated.has(symbol) ? `part of ${symbol}` : symbol)))];
  const shown = new Set(events.filter(({ kind }) => kind === 'dividend').map(({ symbol }) => symbol));
  const counted = partly.filter((symbol) => shown.has(symbol));
  const crowded = placed.length - drawn.length;
  const offLine = events.length - placed.length;
  const notes = [
    crowded ? `${crowded} of these ${crowded === 1 ? 'has' : 'have'} no mark on the chart, because another mark is too close.` : null,
    offLine ? `${offLine} of these ${offLine === 1 ? 'has' : 'have'} no mark, because your line has no figure for that day.` : null,
    undated.length ? `Not marked, because no purchase date is saved: ${nameList(undated)}.` : null,
    events.some(({ kind }) => kind === 'sell') ? 'Your line follows what you hold now, so a sale is marked but does not move it.' : null,
    sales?.state === 'failed' || sales?.state === 'signed-out' ? 'Your saved sales could not be read, so none are shown.' : null,
    ...(shown.size
      ? [
          'A dividend is marked on its ex-date, and the money usually comes later.',
          'Dividends are for the shares you hold now, before tax.',
          counted.length ? `For ${nameList(counted)}, only the shares with a purchase date are counted.` : null,
        ]
      : []),
    doubted.length ? `Dividends are not counted until the split is checked: ${nameList(doubted)}.` : null,
    unread.length ? `Dividends could not be read for ${nameList(unread)}.` : null,
  ];
  return { events, pins, notes: notes.filter((note): note is string => note !== null) };
}
