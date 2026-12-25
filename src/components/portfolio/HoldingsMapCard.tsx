'use client';

import { HeatKeys, HeatTiles, type HeatTile } from '@/components/HeatMap';
import { SKELETON } from '@/components/phone/Figure';
import { kitLabelClass, ListCard, SourceLine, TickerRow } from '@/components/ScreenKit';
import { formatCurrency, formatWholeCurrency } from '@/lib/format';
import { moveWithDay } from '@/lib/home-words';
import { missingLines, moveTogether, rowDay, shadeOf } from '@/lib/market/heat-words';
import { currencyOf, uniqueNames, type ListedWeight } from '@/lib/portfolio-totals';
import { largestOf, type HeldName, type holdingsMap } from '@/lib/portfolio-map';
import { treeMap, type MapSize } from '@/lib/tree-map';
import { formatMove, moveSide } from '@/lib/updates/flat-band';
import type { PortfolioHolding } from '@/types/scanner';

/** The narrowest map a 320 phone gives, and the narrowest beside the rows on a laptop. */
const PHONE: MapSize = { width: 254, height: 220 };
/** Home's height, for more names than the drawing's four: at 220 most of ten names were joined in one "N smaller" tile. */
const PHONE_TALL: MapSize = { width: 254, height: 320 };
const phoneSize = (names: number) => (names > 5 ? PHONE_TALL : PHONE);
const phoneHeight = (names: number) => (phoneSize(names) === PHONE_TALL ? 'h-[320px]' : 'h-[220px]');
const LAPTOP: MapSize = { width: 490, height: 300 };
/** The rows that stand beside the map without outgrowing it. The page's own list has every holding. */
const BESIDE = 6;

const CARD = 'terminal-panel min-w-0 overflow-hidden rounded-panel';
/** "40% of yours", or "62% of your AUD" when two currencies are held, as the list counts it. */
const shareWords = ({ pct, of }: ListedWeight, sample: boolean) => `${Math.round(pct) || 'under 1'}%${of === null ? (sample ? ' of the sample' : ' of yours') : of === 'unknown' ? '' : ` of ${sample ? 'the sample\'s' : 'your'} ${of}`}`;
/** A row's move with its day cut short, or that the day is not known. */
const placed = (move: number, when: string | null) => moveWithDay(formatMove(move), when === null ? null : rowDay(when));
const moveText = (move: number | null) => (move === null ? 'No price' : formatMove(move));

/**
 * What you hold as a map (chart-heat-map-v3.html). It starts at "Sized by how much you hold": the day's figure and the
 * total are said once on Portfolio, and not here. On a laptop the largest names stand beside it as rows; on a phone the
 * page's own list is right under it.
 */
export function HoldingsMapCard({
  holdings,
  read: { maps, notes },
  day,
  whenOf,
  hrefOf,
  onOpen,
  onRest,
  source,
  sample = false,
}: {
  holdings: PortfolioHolding[];
  read: ReturnType<typeof holdingsMap>;
  /** "Wed 23 Dec" when every move is from that day, else "last session". Null with no move read. */
  day: string | null;
  /** The day one holding's move is from, or null when no day came with it. */
  whenOf: (holding: PortfolioHolding) => string | null;
  hrefOf: (holding: PortfolioHolding) => string | undefined;
  /** On a phone a press opens the holding in the page. */
  onOpen?: (holding: PortfolioHolding) => void;
  /** The "N smaller" tile: the page's own list, where each of them is. */
  onRest: () => void;
  source: string;
  /** Look around's sample: nobody holds these, so no word here says "you". */
  sample?: boolean;
}) {
  const what = sample ? 'The sample' : 'What you hold';
  const held = uniqueNames(holdings).length;
  if (maps.length === 0) {
    return (
      <section aria-label="What you hold, by size" data-holdings-map className={`${CARD} p-[16px]`}>
        <p className="text-sub text-ink-2">{held === 1 ? 'You hold 1 name, so there is nothing to compare yet' : 'Fewer than two names can be drawn, so there is nothing to compare yet'}</p>
        {held > 1 ? notes.map((note) => <p key={note} className="text-sub text-ink-2">{note}</p>) : null}
      </section>
    );
  }
  const every = maps.flatMap((map) => map.names);
  const tilesOf = (names: HeldName[], size: MapSize) =>
    treeMap(names, size).map((tile): HeatTile => {
      const one = tile.items.length === 1 ? tile.items[0]! : null;
      const move = moveTogether(tile.items);
      const base = { key: one?.key ?? 'smaller', name: tile.name, text: moveText(move), shade: shadeOf(move), place: tile.place, tooSmall: tile.tooSmall };
      if (!one) return { ...base, onPress: onRest };
      return onOpen ? { ...base, onPress: () => onOpen(one.holding) } : { ...base, href: hrefOf(one.holding) };
    });
  const small = [...new Set(maps.flatMap((map) => treeMap(map.names, phoneSize(map.names.length)).filter((tile) => tile.tooSmall).flatMap((tile) => tile.items)))];
  return (
    <div data-holdings-map className="[container-type:inline-size]">
      <div className="grid gap-[12px] [@container_(min-width:900px)]:grid-cols-[3fr_2fr] [@container_(min-width:900px)]:items-start [@container_(min-width:900px)]:gap-[16px]">
        <section aria-label={`${what}, by size`} className={CARD}>
          <p className="px-[16px] pt-[16px] text-sub text-ink-2">
            {sample ? 'The sample, sized by how much is held' : 'Sized by how much you hold'}{day ? <> · <span className="whitespace-nowrap">{day}</span></> : null}
            {[...missingLines(every, 0), ...notes].map((line) => <span key={line} className="block">{line}</span>)}
          </p>
          {maps.map(({ currency, names }) => (
            <div key={currency} className="mx-[16px] mt-[12px]">
              {maps.length > 1 ? <h3 className={`mb-[4px] ${kitLabelClass}`}>{currency}</h3> : null}
              <div data-map="phone" className={`${phoneHeight(names.length)} [@container_(min-width:900px)]:hidden`}>
                <HeatTiles tiles={tilesOf(names, phoneSize(names.length))} label={maps.length > 1 ? `${what} in ${currency}` : what} />
              </div>
              <div data-map="laptop" className="hidden h-[300px] [@container_(min-width:900px)]:block">
                <HeatTiles tiles={tilesOf(names, LAPTOP)} label={maps.length > 1 ? `${what} in ${currency}` : what} />
              </div>
            </div>
          ))}
          {small.length ? (
            <p className="px-[16px] pt-[8px] text-small text-ink-2 [@container_(min-width:900px)]:hidden">
              {small.map((name) => <span key={name.key} className="block">{`${name.symbol} is too small to label: ${moveText(name.move)}`}</span>)}
            </p>
          ) : null}
          <div className="px-[16px] pb-[16px] pt-[12px]">
            <HeatKeys />
          </div>
        </section>
        <div className="hidden min-w-0 gap-[12px] [@container_(min-width:900px)]:grid">
          <ListCard label={sample ? 'Largest in the sample' : 'Your largest names'}>
            {largestOf(maps, BESIDE).map(({ symbol, holding, weight, share, move }) => {
              const currency = maps.find((map) => map.names.some((name) => name.symbol === symbol))!.currency;
              return (
                <TickerRow
                  key={symbol}
                  symbol={symbol}
                  href={hrefOf(holding)}
                  prefetch={false}
                  note={<span className="block text-xs text-ink-3">{[formatWholeCurrency(weight, currency), ...(share ? [shareWords(share, sample)] : [])].join(' · ')}</span>}
                  value={formatCurrency(holding.currentPrice, currencyOf(holding))}
                  sub={move === null ? 'No price yet' : placed(move, whenOf(holding)).text}
                  subTone={move === null || !placed(move, whenOf(holding)).known ? 'flat' : moveSide(move)}
                />
              );
            })}
          </ListCard>
          {every.length > BESIDE ? <p className="text-small text-ink-2">{`${every.length - BESIDE} more in ${sample ? 'the sample' : 'your holdings'} below`}</p> : null}
        </div>
      </div>
      <div className="mt-[12px]">
        <SourceLine source={source} />
      </div>
    </div>
  );
}

/** The map's shape in grey while prices are read, as tall as the map that takes its place on a phone. */
export function HoldingsMapPending({ names }: { names: number }) {
  return (
    <section aria-label="What you hold, by size" aria-busy className={`${CARD} p-[16px]`}>
      <span className="sr-only">Reading prices for the map</span>
      <span aria-hidden data-skeleton className={`block h-[14px] w-[180px] ${SKELETON}`} />
      <span aria-hidden data-skeleton className={`mt-[12px] block ${phoneHeight(names)} ${SKELETON}`} />
    </section>
  );
}
