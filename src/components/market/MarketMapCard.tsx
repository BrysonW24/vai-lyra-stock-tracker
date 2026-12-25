import Link from 'next/link';
import { HeatKeys, HeatTiles, type HeatTile } from '@/components/HeatMap';
import { SectorCredit } from '@/components/market/SectorCredit';
import { SKELETON } from '@/components/phone/Figure';
import { HeadlineFigure, Notice, PlainRow, SourceLine } from '@/components/ScreenKit';
import { TryAgain } from '@/components/TryAgain';
import type { HeatGroup, HeatMarket } from '@/lib/market/heat-map';
import { missingLines, moveTogether, shadeOf, sideCount, smallerSectors, titled, togetherWords } from '@/lib/market/heat-words';
import { fits, treeMap, type MapSize, type MapTile } from '@/lib/tree-map';
import { formatMove } from '@/lib/updates/flat-band';

/** The narrowest map a phone gives (320 wide), and the narrowest a laptop does. Wider screens have more room, never less. */
const PHONE: MapSize = { width: 254, height: 320 };
const LAPTOP: MapSize = { width: 866, height: 560 };
/** A sector's heading on a laptop, and the gap round its box. */
const HEADING = 24;
const GAP = 4;

const BOX = '[container-type:inline-size]';
const CARD = 'terminal-panel overflow-hidden rounded-panel';
const everyName = (groups: readonly HeatGroup[]) => groups.flatMap((group) => group.names);
const moveText = (move: number | null) => (move === null ? 'No price' : formatMove(move));
export const sectorHref = (group: string) => `/market/${group}`;

/** A sector, or the smaller ones together, which open the list of every sector. */
const groupTile = (tile: MapTile<HeatGroup>): HeatTile => {
  const move = moveTogether(everyName(tile.items));
  const one = tile.items.length === 1 ? tile.items[0]! : null;
  return { key: one?.key ?? 'smaller', name: tile.name, text: moveText(move), shade: shadeOf(move), place: tile.place, tooSmall: tile.tooSmall, href: one ? sectorHref(one.key) : '/market' };
};

const insideOf = (box: MapSize): MapSize => ({ width: box.width - GAP, height: box.height - HEADING - GAP });
const namesIn = (groups: readonly HeatGroup[]) => everyName(groups).sort((a, b) => b.weight - a.weight);
/** A sector's box works when its heading fits and every tile in it can be read. */
const boxWorks = (tile: { name: string; items: readonly unknown[] }, box: MapSize) => {
  const inside = insideOf(box);
  // Room for the heading's move after its name.
  if (inside.height < 44 || !fits(`${tile.name} -00.0%`, { width: inside.width, height: 44 })) return false;
  const tiles = treeMap(namesIn(tile.items as HeatGroup[]), inside);
  return tiles.length > 0 && tiles.every((name) => !name.tooSmall);
};

/** Every sector as a box with its names inside, as a laptop has room for. */
function SectorBoxes({ groups }: { groups: HeatGroup[] }) {
  return (
    <div className="relative h-full">
      {treeMap(groups, LAPTOP, { smaller: smallerSectors, room: boxWorks }).map((box) => {
        const one = box.items.length === 1 ? box.items[0]! : null;
        const href = one ? sectorHref(one.key) : '/market';
        const { place } = box;
        const inside = insideOf({ width: (place.width / 100) * LAPTOP.width, height: (place.height / 100) * LAPTOP.height });
        const move = moveTogether(everyName(box.items));
        const tiles = treeMap(namesIn(box.items), inside).map((tile): HeatTile => {
          const name = tile.items.length === 1 ? tile.items[0]! : null;
          const its = moveTogether(tile.items);
          return { key: name?.key ?? 'smaller', name: tile.name, text: moveText(its), shade: shadeOf(its), place: tile.place, tooSmall: tile.tooSmall, href: name ? `/tickers/${name.symbol}` : href };
        });
        return (
          <section key={one?.key ?? 'smaller'} data-sector-box={box.name} aria-label={box.name} className="absolute flex flex-col p-[2px]" style={{ left: `${place.left}%`, top: `${place.top}%`, width: `${place.width}%`, height: `${place.height}%` }}>
            <Link href={href} prefetch={false} className="flex h-[24px] shrink-0 items-center gap-[4px] truncate px-[2px] text-small hover:underline">
              <b className="font-semibold text-ink">{box.name}</b>
              <span className="tabular-nums text-ink-2">{moveText(move)}</span>
            </Link>
            <div className="min-h-0 flex-1">
              <HeatTiles tiles={tiles} label={`${box.name}, name by name`} />
            </div>
          </section>
        );
      })}
    </div>
  );
}

/** Under the figures: what the map is of, its day, and what it leaves out or greys, a line each. */
export function MapWords({ words, day, open, missing }: { words: string; day: string | null; open: boolean; missing: string[] }) {
  return (
    <p className="mt-[8px] text-sub text-ink-2">
      {/* The day keeps together where the line breaks. */}
      {words}
      {day ? <> · <span className="whitespace-nowrap">{day}{open ? ', so far' : ''}</span></> : null}
      {missing.map((line) => (
        <span key={line} className="block">{line}</span>
      ))}
    </p>
  );
}

export const priceSource = ({ day, open }: Pick<HeatMarket, 'day' | 'open'>) => `Prices: Yahoo Finance${day ? `, ${open ? 'session open' : `${day.split(' ')[0]} close`}` : ''}`;

/** "The market today" on Home, and at the top of the page of every sector. */
export function MarketMapCard({ market }: { market: HeatMarket }) {
  const { groups, names, unsized, when, day, open } = market;
  const title = titled('The market', when);
  const count = sideCount(names);
  const together = togetherWords(names);
  const missing = missingLines(names, unsized.length);
  const enough = names.length > 1;
  const phone = treeMap(groups, PHONE);
  // Beside one very large sector the rest can be too thin to print or press: said in words, with their page a press away.
  const thin = phone.filter((tile) => tile.tooSmall).reduce((sum, tile) => sum + tile.items.length, 0);
  return (
    <div data-market-map className={BOX}>
    <section aria-label={title} className={CARD}>
      <div className="px-[16px] pt-[16px]">
        <HeadlineFigure label={title} value={count ? `${count.count} of ${count.of} ${count.did}` : 'No prices yet'} />
        {together ? <p className="mt-[2px] text-body text-ink-2">{together}</p> : null}
        <MapWords words={enough ? 'US names Lyra scans, sized by company value' : 'Too few names have a company value to draw a map'} day={day} open={open} missing={missing} />
      </div>
      {enough ? (
        <>
          <div data-map="phone" className="mx-[16px] mt-[12px] h-[320px] [@container_(min-width:900px)]:hidden">
            <HeatTiles tiles={phone.map(groupTile)} label={`${title}, by sector`} />
          </div>
          <div data-map="laptop" className="mx-[16px] mt-[8px] hidden h-[560px] [@container_(min-width:900px)]:block">
            <SectorBoxes groups={groups} />
          </div>
          <div className="px-[16px] pt-[12px]">
            <HeatKeys />
          </div>
          {thin ? (
            <ul className="mt-[8px] px-[16px] [@container_(min-width:900px)]:hidden">
              <PlainRow name={`${thin} smaller ${thin === 1 ? 'sector' : 'sectors'}`} tall href="/market" />
            </ul>
          ) : null}
        </>
      ) : null}
      <div className="h-[16px]" />
    </section>
    <div className="mt-[12px]">
      <SourceLine source={priceSource(market)} />
      <SectorCredit />
    </div>
    </div>
  );
}

/** The card's own shape in grey while the figures are read. */
export function MarketMapPending() {
  return (
    <div className={BOX}>
    <section aria-label="The market" aria-busy className={`${CARD} p-[16px]`}>
      <span className="sr-only">Reading the market</span>
      <span aria-hidden data-skeleton className={`block h-[14px] w-[128px] ${SKELETON}`} />
      <span aria-hidden data-skeleton className={`mt-[8px] block h-[34px] w-[200px] max-w-full ${SKELETON}`} />
      <span aria-hidden data-skeleton className={`mt-[16px] block h-[320px] [@container_(min-width:900px)]:h-[560px] ${SKELETON}`} />
    </section>
    </div>
  );
}

/** The prices could not be read: nothing older is drawn as if it were today's. */
export function MarketMapFailed({ lastRead }: { lastRead?: string | null }) {
  return (
    <div data-market-map-failed className="terminal-panel grid gap-[12px] rounded-panel p-[16px]">
      <Notice kind="trouble" headline="Today's prices did not load." lines={['Nothing is shown in its place.']} facts={lastRead ? [`Last good read ${lastRead}`] : undefined} />
      <TryAgain />
    </div>
  );
}
