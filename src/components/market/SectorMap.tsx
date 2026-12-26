'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { HeatKeys, HeatTiles, type HeatTile } from '@/components/HeatMap';
import { MapWords } from '@/components/market/MarketMapCard';
import { SectorCredit } from '@/components/market/SectorCredit';
import { HeadlineFigure, ListCard, PlainRow, SourceLine, TickerRow } from '@/components/ScreenKit';
import { formatListingPrice } from '@/lib/format';
import type { HeatMarket, HeatName } from '@/lib/market/heat-map';
import { missingLines, moveTogether, names as nameCount, priceFrom, priceSource, rowDay, shadeOf, sideCount, titled } from '@/lib/market/heat-words';
import { treeMap, type MapSize, type MapTile } from '@/lib/tree-map';
import { formatMove, moveSide } from '@/lib/updates/flat-band';

const PHONE: MapSize = { width: 254, height: 300 };
/** Beside the list on a laptop. */
const LAPTOP: MapSize = { width: 490, height: 300 };

const moveText = (move: number | null) => (move === null ? 'No price' : formatMove(move));

/**
 * One sector opened (chart-heat-map-v3.html, screen 2): its names by size, the largest ringed, and the same names as a
 * list. A press on a tile rings it and brings its row into view; the "N smaller" tile opens the rest of the list.
 */
export function SectorMap({ name, names, unsized, market }: { name: string; names: HeatName[]; unsized: number; market: Pick<HeatMarket, 'when' | 'day' | 'open'> }) {
  const [picked, setPicked] = useState(names[0]?.symbol);
  const [all, setAll] = useState(false);
  const [goTo, setGoTo] = useState<string | null>(null);
  const list = useRef<HTMLDivElement>(null);
  const phone = useMemo(() => treeMap(names, PHONE), [names]);
  const laptop = useMemo(() => treeMap(names, LAPTOP), [names]);
  const count = sideCount(names);
  // The names with a tile of their own on a phone come first in the list; the rest wait behind one row.
  const first = Math.max(1, phone.filter((tile) => tile.items.length === 1).length);
  const shown = all ? names : names.slice(0, first);

  useEffect(() => {
    if (!goTo) return;
    // The row's own link takes the focus, so a keyboard or a screen reader lands on the name that was chosen.
    const row = list.current?.querySelector<HTMLElement>(`[href="/tickers/${goTo}"]`);
    row?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: 'center' });
    setGoTo(null);
  }, [goTo]);

  const open = (symbol: string) => {
    if (names.findIndex((row) => row.symbol === symbol) >= first) setAll(true);
    setGoTo(symbol);
  };
  const toTile = (tile: MapTile<HeatName>): HeatTile => {
    const one = tile.items.length === 1 ? tile.items[0]! : null;
    const move = moveTogether(tile.items);
    return {
      key: one?.key ?? 'smaller',
      name: tile.name,
      text: moveText(move),
      shade: shadeOf(move),
      place: tile.place,
      tooSmall: tile.tooSmall,
      picked: one ? one.symbol === picked : undefined,
      onPress: () => {
        if (one) setPicked(one.symbol);
        open(tile.items[0]!.symbol);
      },
    };
  };
  const title = titled(name, market.when);
  const map = names.length > 1;

  return (
    <div className="[container-type:inline-size]">
      <div className="grid gap-[12px] [@container_(min-width:900px)]:grid-cols-[3fr_2fr] [@container_(min-width:900px)]:items-start [@container_(min-width:900px)]:gap-[16px]">
        <section aria-label={title} className="terminal-panel min-w-0 overflow-hidden rounded-panel">
          <div className="px-[16px] pt-[16px]">
            <HeadlineFigure label={title} value={names.length ? moveText(moveTogether(names)) : 'Not sized'} />
            {count ? <p className="mt-[2px] text-body text-ink-2">{`${count.count} of ${count.of} ${count.did}`}</p> : null}
            <MapWords words={map ? 'Sized by company value' : names.length === 1 ? 'One name here, so there is nothing to compare' : 'No name here has a company value'} day={market.day} open={market.open} missing={missingLines(names, unsized)} />
          </div>
          {map ? (
            <>
              <div data-map="phone" className="mx-[16px] mt-[12px] h-[300px] [@container_(min-width:900px)]:hidden">
                <HeatTiles tiles={phone.map(toTile)} label={`${title}, name by name`} />
              </div>
              <div data-map="laptop" className="mx-[16px] mt-[12px] hidden h-[300px] [@container_(min-width:900px)]:block">
                <HeatTiles tiles={laptop.map(toTile)} label={`${title}, name by name`} />
              </div>
              <div className="px-[16px] pt-[12px]">
                <HeatKeys />
              </div>
            </>
          ) : null}
          <div className="h-[12px]" />
        </section>
        <div ref={list} className="grid min-w-0 gap-[12px]">
          {names.length ? (
            <ListCard title="Largest first">
              {shown.map(({ symbol, company, price, priceDay, move }) => (
                <TickerRow
                  key={symbol}
                  symbol={symbol}
                  company={company === symbol ? undefined : company}
                  value={formatListingPrice(price, symbol)}
                  sub={move === null ? priceFrom(priceDay) : `${formatMove(move)} ${rowDay(market.when)}`}
                  subTone={move === null ? 'flat' : moveSide(move)}
                  href={`/tickers/${symbol}`}
                  prefetch={false}
                />
              ))}
              {shown.length < names.length ? <PlainRow name={nameCount(names.length - shown.length).replace(' ', ' more ')} tall chevron onClick={() => open(names[first]!.symbol)} /> : null}
            </ListCard>
          ) : null}
          <div>
            <SourceLine source={priceSource(market)} />
            <SectorCredit />
          </div>
        </div>
      </div>
    </div>
  );
}
