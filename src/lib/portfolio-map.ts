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
  /** Its part of everything on this map, in percent. */
  share: number;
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
      return [{ key: name, name, symbol: name, weight, holding: lots[0]!, share: 0, move: lots.map(moveOf).find((move) => move !== null) ?? null }];
    });
    const total = names.reduce((sum, name) => sum + name.weight, 0);
    return { currency, names: names.map((name) => ({ ...name, share: (name.weight / total) * 100 })).sort((a, b) => b.weight - a.weight) };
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
