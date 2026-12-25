/**
 * Portfolio's heat map (chart-heat-map-v3.html): each name you hold sized by what it is worth and coloured by its latest
 * day's move. Pure, so each share can be checked by hand.
 *
 * Two currencies with no rate between them are never on one map. A name with one lot that has no price is out whole,
 * because part of it would be drawn as all of it. So is one whose share splits are not read: its size may be of the wrong
 * number of shares, which is why the page prints no weight for it either. Whatever is left out is named, with why.
 */
import { currencyOf, isPriced, uniqueNames } from '@/lib/portfolio-totals';
import type { MapItem } from '@/lib/tree-map';
import type { PortfolioHolding } from '@/types/scanner';

/** Past this many names a sentence gives their count, not a list. */
const NAMED = 3;

export interface HeldName extends MapItem {
  symbol: string;
  /** The first of its lots, which a press opens. */
  holding: PortfolioHolding;
  /** Its part of every priced holding, as the page's own list counts it, drawn here or not. Null when one of them cannot be put in this currency. */
  share: number | null;
  move: number | null;
}

export interface HeldMap {
  currency: string;
  /** Largest first. */
  names: HeldName[];
}

export interface HoldingsMapInput {
  holdings: PortfolioHolding[];
  /** The currencies the total is printed in: one when the day's rate puts the holdings together. */
  currencies: string[];
  into: (amount: number, from: string, to: string) => number | null;
  moveOf: (holding: PortfolioHolding) => number | null;
}

function whyNot(lots: PortfolioHolding[]): string {
  if (lots.some((lot) => lot.splitUnclear)) return 'share count unclear after a split';
  if (lots.some((lot) => !isPriced(lot))) return 'no price';
  if (lots.some((lot) => lot.splitCheck === 'failed')) return 'share splits could not be read';
  return lots.some((lot) => lot.splitCheck) ? 'checking share splits' : 'no exchange rate';
}

/** What the list gives a name, its lots together: of the whole book, or of its own currency when two are kept apart. */
function listedShare(lots: PortfolioHolding[], apart: boolean): number | null {
  const sum = lots.reduce((all, lot) => all + ((apart ? lot.currencyWeight : lot.portfolioWeight) ?? Number.NaN), 0);
  return sum > 0 ? sum : null;
}

export interface MapDays {
  /** The one session every move is from, else null. */
  day: string | null;
  /** The moves are from different days, or from one that is not known: the card says so. */
  each: boolean;
  /** At least one of those sessions is still open. */
  soFar: boolean;
  /** Every one of them is. */
  open: boolean;
}

/** Australian and US names seldom share a session, so a map says one day only when every move on it is from that day. */
export function mapDays(sessions: ReadonlyArray<{ day: string; open: boolean } | null>): MapDays {
  const first = sessions[0];
  const one = Boolean(first) && sessions.every((session) => session?.day === first!.day);
  return {
    day: one ? first!.day : null,
    each: sessions.length > 0 && !one,
    soFar: sessions.some((session) => session?.open),
    open: sessions.length > 0 && sessions.every((session) => session?.open),
  };
}

/** The largest names of each map, so many in all, so a second currency is never left out by a long first one. */
export function largestOf(maps: readonly HeldMap[], room: number): HeldName[] {
  const longest = Math.max(0, ...maps.map((map) => map.names.length));
  const turns = Array.from({ length: longest }, (_, turn) => maps.flatMap((map) => map.names.slice(turn, turn + 1))).flat();
  const taken = new Set(turns.slice(0, room));
  return maps.flatMap((map) => map.names.filter((name) => taken.has(name)));
}

export function holdingsMap({ holdings, currencies, into, moveOf }: HoldingsMapInput): { maps: HeldMap[]; notes: string[] } {
  const all = uniqueNames(holdings);
  const lotsOf = (name: string) => holdings.filter((holding) => holding.symbol === name);
  const worthIn = (lot: PortfolioHolding, currency: string) => {
    if (lot.splitCheck || lot.splitUnclear || !isPriced(lot)) return null;
    if (currencies.length > 1 && currencyOf(lot) !== currency) return null;
    return into(lot.marketValue, currencyOf(lot), currency);
  };
  const groups = currencies.map((currency): HeldMap => {
    const names = all.flatMap((name): HeldName[] => {
      const lots = lotsOf(name);
      const worth = lots.map((lot) => worthIn(lot, currency));
      const weight = worth.reduce<number>((sum, value) => sum + (value ?? 0), 0);
      if (worth.includes(null) || !(weight > 0)) return [];
      return [{ key: name, name, symbol: name, weight, holding: lots[0]!, share: null, move: lots.map(moveOf).find((move) => move !== null) ?? null }];
    });
    // The list's own weights where it has them, so a name never has two shares on one page.
    const listed = names.map((name) => listedShare(lotsOf(name.symbol), currencies.length > 1));
    const priced = holdings.filter((lot) => isPriced(lot) && (currencies.length === 1 || currencyOf(lot) === currency)).map((lot) => into(lot.marketValue, currencyOf(lot), currency));
    const total = priced.includes(null) ? null : priced.reduce<number>((sum, value) => sum + (value ?? 0), 0);
    const shareOf = (name: HeldName, index: number) => (listed.includes(null) ? total && (name.weight / total) * 100 : listed[index]!);
    return { currency, names: names.map((name, index) => ({ ...name, share: shareOf(name, index) })).sort((a, b) => b.weight - a.weight) };
  });
  const drawn = new Set(groups.flatMap((group) => group.names.map((name) => name.symbol)));
  const maps = groups.filter((group) => group.names.length > 1);
  // One tile alone compares with nothing, so a currency held in one name is said beside the other map.
  const alone = maps.length ? groups.filter((group) => group.names.length === 1).map((group) => `${group.names[0]!.symbol} is your only name in ${group.currency}`) : [];
  const out = all.filter((name) => !drawn.has(name)).map((name) => ({ name, why: whyNot(lotsOf(name)) }));
  const missing = [...new Set(out.map(({ why }) => why))].map((why) => {
    const names = out.filter((row) => row.why === why).map((row) => row.name);
    return `${names.length > NAMED ? `${names.length} names` : names.join(', ')} not drawn: ${why}`;
  });
  return { maps, notes: [...alone, ...missing] };
}
