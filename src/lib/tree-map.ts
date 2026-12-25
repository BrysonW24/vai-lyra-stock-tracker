/**
 * A true tree map: every tile's area is its exact share, and every tile that is drawn can be read and pressed.
 *
 * It is worked out for the narrowest box a screen gives it and placed in percent, so a wider box only adds room. A name
 * whose tile would be too small for its words, or for a finger, joins one "N smaller" tile. Nothing is dropped.
 */

export interface MapItem {
  key: string;
  name: string;
  /** Its size. An item without one above zero has no place on a map: the screen says so in words. */
  weight: number;
}

/** In percent of the map. */
export interface Place {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface MapTile<T extends MapItem> {
  /** The one item, or every item the "N smaller" tile stands for, largest first. */
  items: T[];
  /** The item's own name, or "4 smaller". */
  name: string;
  place: Place;
  /** Too small for its words and with nothing to join, as the 2% of a portfolio held in two names is. */
  tooSmall: boolean;
}

export interface MapSize {
  width: number;
  height: number;
}

/** The smallest side a finger can press. */
const PRESS = 44;
/** A tile's own edges: 6 each side of the words, and its 1px border. */
const EDGES = 14;

/** Roughly how wide 12px bold words are, counted on the wide side so a name is never cut. */
export function wordsWidth(words: string): number {
  let width = 0;
  for (const letter of words) width += /[MWmw%@]/.test(letter) ? 11 : /[A-Z]/.test(letter) ? 8.6 : /[a-z0-9+-]/.test(letter) ? 7.4 : 4;
  return width;
}

/** The widest second line a tile prints, "+12.3%" or "No price", in regular 12px. */
const MOVE_WIDTH = 48;
export const fits = (name: string, box: MapSize) => box.height >= PRESS && box.width >= Math.max(PRESS, MOVE_WIDTH + EDGES, wordsWidth(name) + EDGES);

type Rect = { x: number; y: number; w: number; h: number };

/** Squarified (Bruls, Huizing and van Wijk, 2000): rows laid along the shorter side, each kept as near square as it can be. */
export function squarify(weights: readonly number[], size: MapSize): Rect[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const areas = weights.map((weight) => (weight / total) * size.width * size.height);
  const out: Rect[] = [];
  let free: Rect = { x: 0, y: 0, w: size.width, h: size.height };
  let from = 0;
  while (from < areas.length) {
    const side = Math.min(free.w, free.h);
    const worst = (to: number) => {
      const row = areas.slice(from, to);
      const sum = row.reduce((all, area) => all + area, 0);
      return Math.max(...row.map((area) => Math.max((side * side * area) / (sum * sum), (sum * sum) / (side * side * area))));
    };
    let to = from + 1;
    while (to < areas.length && worst(to + 1) <= worst(to)) to += 1;
    const sum = areas.slice(from, to).reduce((all, area) => all + area, 0);
    const deep = sum / side;
    let along = 0;
    for (const area of areas.slice(from, to)) {
      const long = area / deep;
      out.push(free.w >= free.h ? { x: free.x, y: free.y + along, w: deep, h: long } : { x: free.x + along, y: free.y, w: long, h: deep });
      along += long;
    }
    free = free.w >= free.h ? { x: free.x + deep, y: free.y, w: free.w - deep, h: free.h } : { x: free.x, y: free.y + deep, w: free.w, h: free.h - deep };
    from = to;
  }
  return out;
}

export interface MapOptions {
  /** What the joined tile is called. "4 smaller" unless said otherwise. */
  smaller?: (count: number) => string;
  /** Whether an item's tile works at this size. Its words and a finger, unless said otherwise. */
  room?: (tile: { name: string; items: readonly MapItem[] }, box: MapSize) => boolean;
}

/**
 * The tiles, largest first. As many items as fit get a tile of their own and the rest share one. When no way of joining
 * them leaves every tile readable, the way with the fewest unreadable ones is drawn, and those say so (`tooSmall`).
 */
export function treeMap<T extends MapItem>(items: readonly T[], size: MapSize, { smaller = (count) => `${count} smaller`, room = (tile, box) => fits(tile.name, box) }: MapOptions = {}): MapTile<T>[] {
  const sized = items.filter((item) => Number.isFinite(item.weight) && item.weight > 0).sort((a, b) => b.weight - a.weight);
  if (sized.length === 0) return [];
  let best: MapTile<T>[] | null = null;
  let bestBad = Infinity;
  for (let own = sized.length; own >= 0; own -= 1) {
    // One item joined to nothing is only itself with its name taken away.
    if (own === sized.length - 1) continue;
    const joined = sized.slice(own);
    const groups = sized.slice(0, own).map((item) => ({ name: item.name, items: [item], weight: item.weight }));
    if (joined.length) groups.push({ name: smaller(joined.length), items: joined, weight: joined.reduce((sum, item) => sum + item.weight, 0) });
    groups.sort((a, b) => b.weight - a.weight);
    const rects = squarify(groups.map((group) => group.weight), size);
    const tiles = groups.map((group, index): MapTile<T> => {
      const { x, y, w, h } = rects[index]!;
      return {
        items: group.items,
        name: group.name,
        place: { left: (x / size.width) * 100, top: (y / size.height) * 100, width: (w / size.width) * 100, height: (h / size.height) * 100 },
        tooSmall: !room(group, { width: w, height: h }),
      };
    });
    const bad = tiles.filter((tile) => tile.tooSmall).length;
    if (bad === 0) return tiles;
    // All in one tile is no map, so it is only ever drawn when nothing else can be.
    if (own > 0 && bad < bestBad) [best, bestBad] = [tiles, bad];
  }
  return best ?? [];
}
