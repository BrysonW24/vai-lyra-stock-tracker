/**
 * The figures under Portfolio's first card (portfolio-v3.html): what it is worth, the day's move and a year of
 * dividends, as the words and money each tile prints. Pure, so each can be checked by hand.
 *
 * A figure for part of the holdings says how many it covers and names the rest. One that is not known is left out
 * and said in words: never a nought.
 */
import type { StatTile } from '@/components/ScreenKitCards';
import { formatWholeMoney } from '@/lib/format';
import { localDayIso } from '@/lib/local-day';
import { barPriceAsOf, listingOf, quoteWhen, type PriceStamp } from '@/lib/price-as-of';
import { signedPct } from '@/lib/portfolio-first-card';
import { dayPushes, type DayPush } from '@/lib/portfolio-lines';
import { uniqueNames } from '@/lib/portfolio-totals';
import type { HoldingActions } from '@/lib/market/corporate-actions';
import type { ActionsBySymbol } from '@/lib/request-holding-actions';
import type { PortfolioHolding } from '@/types/scanner';

const DAY_MS = 86_400_000;
/** The zone ex-dividend dates are stated in. */
export const EX_DATE_ZONE = 'America/New_York';
/** Past this many a list of names is a count. */
const MAX_NAMED = 3;

type Held = Pick<PortfolioHolding, 'symbol' | 'quantity' | 'splitCheck' | 'splitUnclear'>;

/** The first and last ex-date of a window this far apart are the same payment of the year, a year on. */
const SAME_PAYMENT_DAYS = 350;

/**
 * The dividends of the last 12 months, newest first, those still to come, and the splits. Each share is read on its
 * own market's day: Sydney's for an ASX share, else New York's, where ex-dividend dates are stated.
 *
 * Many shares go ex-dividend 364 days apart, so for a day or two a year the window holds one payment twice: five
 * quarters, or a yearly dividend doubled. When the oldest and the newest are that far apart the oldest is left out.
 */
export function yearOfDividends(known: HoldingActions | null | undefined, symbol: string, now: Date) {
  const zone = symbol.endsWith('.AX') ? 'Australia/Sydney' : EX_DATE_ZONE;
  const today = localDayIso(now, zone);
  const yearAgo = localDayIso(new Date(now.getTime() - 365 * DAY_MS), zone);
  const inWindow = known?.dividends.filter((d) => d.exDate <= today && d.exDate >= yearAgo) ?? [];
  const days = inWindow.map((d) => d.exDate).sort();
  const oldest = days[0];
  const newest = days.at(-1);
  const twice = oldest !== undefined && newest !== undefined && (Date.parse(newest) - Date.parse(oldest)) / DAY_MS >= SAME_PAYMENT_DAYS;
  return {
    upcoming: known?.dividends.filter((d) => d.exDate > today) ?? [],
    recent: (twice ? inWindow.filter((d) => d.exDate !== oldest) : inWindow).reverse(),
    splits: known?.splits.filter((split) => split.date >= yearAgo) ?? [],
  };
}

/**
 * What a holding's last 12 months of dividends come to on the shares held now: how many were paid and the money.
 * Null when nothing was read. The money is null when dividends were paid but the share count is in doubt or the
 * currency is not one Lyra can name; with none paid it is a nought that is known.
 */
export function yearPaid(holding: Held, actions: ActionsBySymbol | null, now: Date): { times: number; amount: number | null; currency: string } | null {
  const known = actions?.[holding.symbol];
  if (!known) return null;
  const { recent } = yearOfDividends(known, holding.symbol, now);
  const currency = known.currency ?? '';
  if (!recent.length) return { times: 0, amount: 0, currency };
  if (holding.splitCheck || holding.splitUnclear || !/^[A-Z]{3}$/.test(currency)) return { times: recent.length, amount: null, currency };
  return { times: recent.length, amount: recent.reduce((sum, dividend) => sum + dividend.amount, 0) * holding.quantity, currency };
}

/** A figure in one currency over some or all of the names it is for. */
export interface PartFigure {
  currency: string;
  money: number;
  /** Names counted, and names there are. With none counted `money` is no figure: only `leftOut` is to be said. */
  read: number;
  of: number;
  leftOut: string[];
}

/**
 * The holdings' last 12 months of dividends on the shares held now, in `currency`. A holding whose dividends were not
 * read, or cannot be put in that currency, is left out and named.
 */
export function bookDividends(
  holdings: Held[],
  actions: ActionsBySymbol | null,
  currency: string,
  into: (amount: number, from: string) => number | null,
  now: Date = new Date(),
): PartFigure {
  const names = [...new Set(holdings.map((holding) => holding.symbol))];
  const paid = holdings.map((holding) => {
    const year = yearPaid(holding, actions, now);
    if (year === null || year.amount === null) return null;
    return year.amount === 0 ? 0 : into(year.amount, year.currency);
  });
  const leftOut = names.filter((name) => holdings.some((holding, at) => holding.symbol === name && paid[at] === null));
  const money = holdings.reduce((sum, holding, at) => (leftOut.includes(holding.symbol) ? sum : sum + (paid[at] ?? 0)), 0);
  return { currency, money, read: names.length - leftOut.length, of: names.length, leftOut };
}

/** The day's move of the holdings a move was read for. The percent is given only when that is all of them. */
export interface DayFigure extends PartFigure {
  pct: number | null;
  /** When the moves are from: "today", "on Thursday", or "last session" when they are not all from one day. */
  when: string;
}

/** The day's figure and each counted holding's part of it, largest gain first. */
export interface DayParts {
  figure: DayFigure;
  pushes: DayPush[];
}

/** The same sum as the bars of what moved, in the currency the total is printed in. With no move read, every name is left out. */
export const dayFigure = (...read: Parameters<typeof dayParts>): DayFigure => dayParts(...read).figure;

export function dayParts(
  holdings: PortfolioHolding[],
  moveOf: (holding: PortfolioHolding) => number | null,
  currency: string,
  audPerUsd: number | null,
  whenOf: (counted: PortfolioHolding[]) => string,
): DayParts {
  const names = uniqueNames(holdings);
  // A name with one lot that cannot be read is out whole: half a holding's move is nobody's figure.
  const unread = names.filter((name) => holdings.some((holding) => holding.symbol === name && moveOf(holding) === null));
  const counted = holdings.filter((holding) => !unread.includes(holding.symbol));
  const pushes = dayPushes(counted, moveOf, audPerUsd, currency);
  if (!pushes) return { figure: { currency, money: 0, pct: null, read: 0, of: names.length, leftOut: names, when: '' }, pushes: [] };
  const leftOut = [...unread, ...pushes.leftOut];
  const figure: DayFigure = {
    currency,
    money: pushes.totalMoney,
    pct: leftOut.length === 0 ? pushes.totalPct : null,
    read: names.length - leftOut.length,
    of: names.length,
    leftOut,
    when: whenOf(counted.filter((holding) => !leftOut.includes(holding.symbol))),
  };
  return { figure, pushes: pushes.pushes };
}

/**
 * When the prices behind a total are from: 'now' only while every one of them is a fresh price from a session still
 * open, else the day they share ("At the Thu 24 Dec close"). A scanned name's time while its session is open is when
 * Lyra read it, and is called that. Prices from different sessions are said to be, and with
 * no price that has a date nothing is claimed.
 */
export function worthWhen(prices: readonly PriceStamp[], now: Date = new Date()): string | undefined {
  if (prices.length === 0) return undefined;
  const live = (price: PriceStamp) =>
    quoteWhen({ symbol: price.symbol, asOf: price.stamp, sessionDate: price.sessionDate ?? (price.priceFinal === false ? null : price.priceDay) }, now).live;
  if (prices.every(live)) return 'now';
  const read = prices.map((price) => {
    const label = barPriceAsOf(price.sessionDate ? { ...price, priceDay: price.sessionDate, priceFinal: true } : price, now)?.label;
    if (label?.startsWith('close, ')) return `At the ${label.slice('close, '.length)} close`;
    return label && `${price.priceFinal === false ? 'Read at' : 'At'} ${label}`;
  });
  if (read.every((label) => label === undefined)) return undefined;
  const [label] = read;
  if (!label || read.some((other) => other !== label)) return eachClose(prices, read) ?? 'Each at its latest price';
  return label;
}

/** "At the US Wed 23 Dec and ASX Thu 24 Dec closes", the earlier day first. Null unless every price is a close and each exchange has one. */
function eachClose(prices: readonly PriceStamp[], read: ReadonlyArray<string | undefined>): string | null {
  const closes = new Map<string, string>();
  for (const [place, price] of prices.entries()) {
    const close = read[place]?.match(/^At the (.+) close$/)?.[1];
    const listing = listingOf(price.symbol);
    const market = listing.sessions ?? listing.place;
    if (!close || (closes.get(market) ?? close) !== close) return null;
    closes.set(market, close);
  }
  const dayOf = (market: string) => prices.flatMap((price) => {
    const listing = listingOf(price.symbol);
    return (listing.sessions ?? listing.place) === market ? [price.sessionDate ?? price.priceDay ?? ''] : [];
  })[0] ?? '';
  return `At the ${[...closes].sort(([a], [b]) => dayOf(a).localeCompare(dayOf(b))).map(([market, close]) => `${market} ${close}`).join(' and ')} closes`;
}

export interface BookFigures {
  /** One for each currency held; one in all when the day's rate puts them together. Empty when nothing is priced. */
  worth: Array<{ currency: string; value: number; /** As `worthWhen` gives it. */ when?: string }>;
  /** No total because every share count is unclear after a split, though a price was read. */
  countUnclear?: boolean;
  /** One for each entry of `worth`, a currency with no move read included, so its holdings are named. */
  days: DayFigure[];
  /** 'reading' until the read ends, null when it failed, undefined when it is not asked for. */
  dividends: PartFigure[] | 'reading' | null | undefined;
  /** Look around's sample, which nobody holds. */
  sample?: boolean;
}

const named = (names: string[]) => (names.length > MAX_NAMED ? `${names.length} holdings` : names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? ''));
const signed = (money: number, currency: string) => `${Math.round(money) > 0 ? '+' : ''}${formatWholeMoney(money, currency)}`;
const toneOf = (money: number): StatTile['tone'] => (Math.round(money) > 0 ? 'up' : Math.round(money) < 0 ? 'down' : undefined);
const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** The tiles in the drawing's order, and the sentences that go under them, each on a line of its own. */
export function figureTiles({ worth, countUnclear, days, dividends, sample = false }: BookFigures): { tiles: StatTile[]; notes: string[] } {
  // Two currencies with no rate between them are never added: each figure names its own.
  const label = (words: string, currency: string) => (worth.length > 1 ? `${words}, ${currency}` : words);
  const tiles: StatTile[] = worth.map(({ currency, value, when }) => ({
    label: label(when === 'now' ? 'Worth now' : 'Worth', currency),
    figure: formatWholeMoney(value, currency),
    ...(when && when !== 'now' ? { second: when } : {}),
  }));
  const notes: string[] = [];
  if (worth.length === 0) notes.push(countUnclear ? 'No total until the share count is clear.' : 'No total until a price is read.');

  const moved = days.filter((day) => day.read > 0);
  for (const day of moved) {
    tiles.push({
      label: label(capital(day.when), day.currency),
      figure: signed(day.money, day.currency),
      second: day.pct === null ? `${day.read} of ${day.of} holdings` : signedPct(day.pct),
      tone: toneOf(day.money),
    });
  }
  const unmoved = [...new Set(days.flatMap((day) => day.leftOut))];
  if (moved.length > 0 && unmoved.length) notes.push(`The day's move leaves out ${named(unmoved)}.`);
  if (worth.length > 0 && moved.length === 0) notes.push('Latest move not known.');

  if (dividends === 'reading') tiles.push({ label: 'Dividends, 12 months', figure: 'Reading' });
  else if (dividends?.some((paid) => paid.read > 0)) {
    for (const paid of dividends.filter((each) => each.read > 0)) {
      tiles.push({
        label: label('Dividends, 12 months', paid.currency),
        figure: paid.money > 0 ? formatWholeMoney(paid.money, paid.currency) : 'None',
        second: paid.leftOut.length ? `${paid.read} of ${paid.of} holdings` : paid.money > 0 && !sample ? 'on shares you hold now' : undefined,
      });
    }
    const missing = [...new Set(dividends.flatMap((paid) => paid.leftOut))];
    if (missing.length) notes.push(`Dividends are on the shares ${sample ? 'in the sample' : 'you hold now'}, without ${named(missing)}.`);
  } else if (dividends !== undefined) notes.push('Dividends could not be read just now.');
  return { tiles, notes };
}
