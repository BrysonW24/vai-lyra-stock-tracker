import { describe, expect, it } from 'vitest';
import { fits, squarify, treeMap, type MapItem } from '@/lib/tree-map';

const items = (...weights: number[]): MapItem[] => weights.map((weight, at) => ({ key: `K${at}`, name: `NAM${at}`, weight }));
const PHONE = { width: 254, height: 320 };
const px = (place: { left: number; top: number; width: number; height: number }, size = PHONE) => ({
  x: (place.left / 100) * size.width, y: (place.top / 100) * size.height, w: (place.width / 100) * size.width, h: (place.height / 100) * size.height,
});
/** A repeatable run of made-up sizes, some thousands of times larger than others as companies are. */
const madeUp = (seed: number, count: number) => {
  let at = seed;
  const next = () => (at = (at * 48271) % 2147483647) / 2147483647;
  return Array.from({ length: count }, () => Math.exp(next() * 8));
};

describe('a true tree map', () => {
  it('gives every tile its exact share, inside the map, with none over another', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const weights = madeUp(seed, 1 + (seed % 60));
      const total = weights.reduce((sum, weight) => sum + weight, 0);
      const tiles = treeMap(items(...weights), PHONE);
      const boxes = tiles.map((tile) => px(tile.place));
      tiles.forEach((tile, at) => {
        const share = tile.items.reduce((sum, item) => sum + item.weight, 0) / total;
        expect((boxes[at]!.w * boxes[at]!.h) / (PHONE.width * PHONE.height)).toBeCloseTo(share, 8);
        expect(boxes[at]!.x).toBeGreaterThanOrEqual(-1e-6);
        expect(boxes[at]!.y).toBeGreaterThanOrEqual(-1e-6);
        expect(boxes[at]!.x + boxes[at]!.w).toBeLessThanOrEqual(PHONE.width + 1e-6);
        expect(boxes[at]!.y + boxes[at]!.h).toBeLessThanOrEqual(PHONE.height + 1e-6);
      });
      for (const [i, a] of boxes.entries()) {
        for (const b of boxes.slice(i + 1)) {
          const over = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
          expect(over).toBeLessThan(1e-4);
        }
      }
    }
  });

  it('drops no item: each is on its own tile or counted in the "smaller" one', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const all = items(...madeUp(seed, 1 + (seed % 60)));
      const tiles = treeMap(all, PHONE);
      expect(tiles.flatMap((tile) => tile.items.map((item) => item.key)).sort()).toEqual(all.map((item) => item.key).sort());
      for (const tile of tiles) expect(tile.name).toBe(tile.items.length === 1 ? tile.items[0]!.name : `${tile.items.length} smaller`);
    }
  });

  it('leaves every tile with words big enough for them and for a finger, and says which one is not', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      for (const tile of treeMap(items(...madeUp(seed, 2 + (seed % 60))), PHONE)) {
        const { w, h } = px(tile.place);
        expect(tile.tooSmall).toBe(!fits(tile.name, { width: w, height: h }));
        if (!tile.tooSmall) expect(Math.min(w, h)).toBeGreaterThanOrEqual(44 - 1e-9);
      }
    }
  });

  it('keeps a lone small name at its true size, marked, and never joins one name to nothing', () => {
    const tiles = treeMap(items(99, 1), PHONE);
    expect(tiles.map(({ name, tooSmall }) => [name, tooSmall])).toEqual([['NAM0', false], ['NAM1', true]]);
  });

  it('never folds the largest into the smaller ones, however far ahead it is', () => {
    const tiles = treeMap(items(9000, 3, 2, 1), PHONE);
    expect(tiles.map(({ name, tooSmall }) => [name, tooSmall])).toEqual([['NAM0', false], ['3 smaller', true]]);
  });

  it('leaves out an item with no size, and draws nothing for none', () => {
    expect(treeMap(items(5, 0, Number.NaN, -3, 4), PHONE).flatMap((tile) => tile.items.map((item) => item.key))).toEqual(['K0', 'K4']);
    expect(treeMap([], PHONE)).toEqual([]);
  });

  it('lays equal parts as near squares', () => {
    expect(squarify([1, 1, 1, 1], { width: 100, height: 100 }).map(({ w, h }) => [Math.round(w), Math.round(h)])).toEqual([[50, 50], [50, 50], [50, 50], [50, 50]]);
  });
});
