import type { Slot } from '@/lib/theme-facts';

/** A colour that names a thing, by its place in the kit's series. Written whole so the stylesheet keeps them. */
export const BG: Record<Slot, string> = {
  1: 'bg-series-1', 2: 'bg-series-2', 3: 'bg-series-3', 4: 'bg-series-4', 5: 'bg-series-5', 6: 'bg-series-6', 7: 'bg-series-7', 8: 'bg-series-8', quiet: 'bg-line-strong',
};
export const STROKE: Record<Slot, string> = {
  1: 'stroke-series-1', 2: 'stroke-series-2', 3: 'stroke-series-3', 4: 'stroke-series-4', 5: 'stroke-series-5', 6: 'stroke-series-6', 7: 'stroke-series-7', 8: 'stroke-series-8', quiet: 'stroke-line-strong',
};
export const FILL: Record<Slot, string> = {
  1: 'fill-series-1', 2: 'fill-series-2', 3: 'fill-series-3', 4: 'fill-series-4', 5: 'fill-series-5', 6: 'fill-series-6', 7: 'fill-series-7', 8: 'fill-series-8', quiet: 'fill-line-strong',
};
/** A picture on a tile: 52px on a phone, taller on a laptop, as drawn. */
export const TILE = 'h-[52px] lg:h-[118px]';
