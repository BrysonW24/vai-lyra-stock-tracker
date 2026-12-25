import Link from 'next/link';
import type { Shade } from '@/lib/market/heat-words';
import type { Place } from '@/lib/tree-map';

/**
 * The kit's `.heat` as a true tree map (chart-heat-map-v3.html: x-map, x-pick and x-flat): each tile sits at its exact
 * share and prints its name and its move, so colour never says it alone. `src/lib/tree-map.ts` places the tiles.
 */
export interface HeatTile {
  key: string;
  name: string;
  /** The move as printed, "+0.7%", or "No price". */
  text: string;
  shade: Shade;
  place: Place;
  /** Drawn at its true size with no words and no press: the screen counts it in words. */
  tooSmall?: boolean;
  href?: string;
  onPress?: () => void;
  picked?: boolean;
}

/**
 * A pale fill is nearly the card's own colour (1.14 to 1 for a rise in dark), so its edge is a grey line: 3 to 1 or more
 * against the card and against the fill, in both themes. Grey, not green or red, so a small move looks no bigger.
 * The solid fills stand clear of the card on their own.
 */
const EDGE = 'ring-1 ring-inset ring-ink-dim/80';
const LOOK: Record<Shade, string> = {
  'up-strong': 'bg-positive text-panel',
  up: `bg-positive-tint text-ink ${EDGE}`,
  flat: `bg-well text-ink-2 ${EDGE}`,
  down: `bg-negative-tint text-ink ${EDGE}`,
  'down-strong': 'bg-negative text-panel',
};
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-focus';

/** The map itself. It fills the box it is put in, so the caller gives the height. */
export function HeatTiles({ tiles, label }: { tiles: HeatTile[]; label: string }) {
  return (
    <ul aria-label={label} className="relative h-full">
      {tiles.map(({ key, name, text, shade, place, tooSmall, href, onPress, picked }) => {
        // A column from the top: a button left to itself centres its words down the tile.
        const look = `flex h-full w-full flex-col justify-start overflow-hidden rounded-[4px] border border-panel px-[6px] py-[4px] text-left text-small leading-[1.3] ${LOOK[shade]} ${picked ? 'outline outline-2 -outline-offset-[3px] outline-ink' : FOCUS}`;
        const words = (
          <>
            <b className="block truncate font-semibold">{name}</b>
            <span className="block tabular-nums">{text}</span>
          </>
        );
        return (
          <li key={key} data-heat-tile={name} data-shade={shade} className="absolute" style={{ left: `${place.left}%`, top: `${place.top}%`, width: `${place.width}%`, height: `${place.height}%` }}>
            {tooSmall ? (
              <span className={look}>
                <span className="sr-only">{`${name} ${text}`}</span>
              </span>
            ) : href ? (
              // Never loaded ahead: a dozen tiles would ask for a dozen pages before anyone chose one.
              <Link href={href} prefetch={false} aria-label={`${name} ${text}`} className={look}>
                {words}
              </Link>
            ) : onPress ? (
              <button type="button" onClick={onPress} aria-pressed={picked} aria-label={`${name} ${text}`} className={look}>
                {words}
              </button>
            ) : (
              <span className={look}>{words}</span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

const KEYS: Array<[Shade, string]> = [
  ['down-strong', 'Fell 1% or more'],
  ['down', 'Fell'],
  ['up', 'Rose'],
  ['up-strong', 'Rose 1% or more'],
];

export function HeatKeys() {
  return (
    <ul aria-label="What the colours mean" className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
      {KEYS.map(([shade, words]) => (
        <li key={shade} className="inline-flex min-h-[24px] items-center gap-[6px]">
          <span aria-hidden className={`h-[10px] w-[10px] shrink-0 rounded-[4px] ${LOOK[shade]}`} />
          {words}
        </li>
      ))}
    </ul>
  );
}
