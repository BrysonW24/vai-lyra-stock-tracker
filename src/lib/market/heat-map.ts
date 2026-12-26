/**
 * The scan as a map (chart-heat-map-v3.html): each name sized by what the company is worth, coloured by its latest day's
 * move, and grouped by sector. Pure, so each figure can be checked by hand; `readScanList` reads what goes in.
 *
 * A name with no company value has no size, so it is not drawn: it is counted, with its reason. A name whose move is not
 * from the latest session keeps its tile, in grey. Neither is ever drawn as 0.
 */
import { dayLabel } from '@/lib/local-day';
import { moveDayWords, moveSession } from '@/lib/home-words';
import type { ScanListRow } from '@/lib/market/scan-list';
import { SECTOR_NAMES, sectorOf, type SectorId } from '@/lib/market/sectors';
import { NO_FIGURE_WORDS } from '@/lib/sec/company-value';
import { moveTogether } from '@/lib/market/heat-words';
import type { MapItem } from '@/lib/tree-map';
import type { SignalRow } from '@/types/scanner';

/** The group for a name no source gives a sector. */
export const NO_SECTOR = { id: 'none', name: 'No sector' } as const;
export type GroupId = SectorId | typeof NO_SECTOR.id;

/** The group's name, or null when the word names no group. */
export function groupName(id: string): string | null {
  if (id === NO_SECTOR.id) return NO_SECTOR.name;
  return Object.hasOwn(SECTOR_NAMES, id) ? SECTOR_NAMES[id as SectorId] : null;
}

export interface HeatName extends MapItem {
  symbol: string;
  company: string;
  price: number;
  /** Percent on the latest session, or null when it is not known for that day. */
  move: number | null;
  /** The day of its own price, "Tue 22 Dec", which can be before the map's. Null when it is not known. */
  priceDay: string | null;
  group: GroupId;
}

export interface HeatGroup extends MapItem {
  key: GroupId;
  /** The move of its names together. Null when none of them has one. */
  move: number | null;
  /** Largest first. */
  names: HeatName[];
}

export interface UnsizedName {
  symbol: string;
  company: string;
  price: number;
  /** The day of that price, or null when it is not known. */
  priceDay: string | null;
  group: GroupId;
  /** Why it has no company value, in words. */
  why: string;
}

export interface HeatMarket {
  groups: HeatGroup[];
  /** Largest first. */
  names: HeatName[];
  unsized: UnsizedName[];
  /** The moves are one session's: "today" or "on Wednesday". */
  when: string;
  /** "Wed 23 Dec", or null when no name has a dated price. */
  day: string | null;
  /** That session is still open, so its moves are not final. */
  open: boolean;
}

const largest = (a: MapItem, b: MapItem) => b.weight - a.weight;

export function heatMarket(rows: readonly ScanListRow[], signals: readonly SignalRow[], now: Date = new Date()): HeatMarket {
  const bySymbol = new Map(signals.map((signal) => [signal.symbol, signal]));
  const sessionOf = (symbol: string) => {
    const signal = bySymbol.get(symbol);
    return signal ? moveSession(signal) : null;
  };
  const latest = rows.map((row) => sessionOf(row.symbol)?.day ?? '').sort().at(-1) || null;
  const onLatest = rows.filter((row) => latest !== null && sessionOf(row.symbol)?.day === latest);

  const names: HeatName[] = [];
  const unsized: UnsizedName[] = [];
  for (const row of rows) {
    const group: GroupId = sectorOf(row.symbol)?.id ?? NO_SECTOR.id;
    const own = sessionOf(row.symbol);
    const said = { symbol: row.symbol, company: row.companyName, price: row.price, priceDay: own && dayLabel(own.day), group };
    const { value, reason } = row.companyValue;
    if (value === null) unsized.push({ ...said, why: NO_FIGURE_WORDS[reason] });
    else names.push({ ...said, key: row.symbol, name: row.symbol, weight: value, move: onLatest.includes(row) ? row.dayMove : null });
  }
  names.sort(largest);
  const groups = [...new Set(names.map((name) => name.group))]
    .map((key): HeatGroup => {
      const inside = names.filter((name) => name.group === key);
      return {
        key,
        name: groupName(key)!,
        weight: inside.reduce((sum, name) => sum + name.weight, 0),
        move: moveTogether(inside),
        names: inside,
      };
    })
    .sort(largest);
  return {
    groups,
    names,
    unsized: unsized.sort((a, b) => a.symbol.localeCompare(b.symbol)),
    // Every one of these has the same day, but one still open among closes would make it two.
    when: latest === null ? 'last session' : moveDayWords([{ symbol: '', priceDay: latest, priceFinal: !onLatest.some((row) => sessionOf(row.symbol)?.open) }], now),
    day: latest && dayLabel(latest),
    open: onLatest.some((row) => sessionOf(row.symbol)?.open),
  };
}
