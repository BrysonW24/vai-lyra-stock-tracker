'use client';

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { GroupLabel, HeadlineRow, ICON, ListCard } from '@/components/ScreenKit';
import { Segmented } from '@/components/ScreenKitForms';
import { TrendTiles, type TrendTile } from '@/components/world-today/TrendTiles';
import { WhatChanged } from '@/components/world-today/WhatChanged';
import type { Market, Tile, World } from '@/lib/world-today/world';
import { FRAMES, type Frame } from '@/lib/world-today/words';

const WHY = { ok: 'no trend', late: 'late', stuck: 'stuck', none: 'not yet' } as const;
const asTrend = ({ id, short, name, state, trends }: Tile, frame: Frame): TrendTile => ({ id, short, name, mark: trends[frame], why: WHY[state] });

/** How many of a market's charts point each way. One with no trend is in `off`, never in a count. */
export function countTrends(market: Market, frame: Frame) {
  const count = { up: 0, flat: 0, down: 0, off: 0 };
  for (const { tiles } of market.groups) for (const { trends } of tiles) count[trends[frame] ?? 'off'] += 1;
  return count;
}

const PARTS = [['up', 'bg-positive'], ['flat', 'bg-line-strong'], ['down', 'bg-negative'], ['off', 'border-2 border-line-strong']] as const;

/** One market: its counts, and one bar cut by direction with a hollow end for charts that are late or stuck. */
function MarketBar({ market, frame }: { market: Market; frame: Frame }) {
  const count = countTrends(market, frame);
  return (
    <span className="grid min-w-0 flex-1 gap-[6px]">
      <span className="flex flex-wrap items-baseline justify-between gap-x-[8px] text-sub">
        <b className="font-semibold text-ink">
          <span className="min-[360px]:hidden">{market.short}</span>
          <span className="hidden min-[360px]:inline">{market.title}</span>
        </b>
        <span className="flex gap-[10px] font-semibold tabular-nums text-ink">
          <span className="text-positive"><span className="sr-only">{`${count.up} rising, `}</span><span aria-hidden>▲{count.up}</span></span>
          <span><span className="sr-only">{`${count.flat} flat, `}</span><span aria-hidden>▬{count.flat}</span></span>
          <span className="text-negative-soft"><span className="sr-only">{`${count.down} falling`}</span><span aria-hidden>▼{count.down}</span></span>
        </span>
      </span>
      <span aria-hidden className="flex h-[8px] gap-[2px] overflow-hidden rounded-full">
        {PARTS.map(([way, look]) => (count[way] ? <span key={way} data-way={way} className={`block min-w-[2px] basis-0 ${look}`} style={{ flexGrow: count[way] }} /> : null))}
      </span>
    </span>
  );
}

function Key() {
  return (
    <p className="flex flex-wrap gap-x-[12px] px-[16px] py-[10px] text-small text-ink-3">
      <span className="text-positive">▲ rising</span>
      <span>▬ flat</span>
      <span className="text-negative-soft">▼ falling</span>
      <span>Direction, not good or bad</span>
    </p>
  );
}

/**
 * The wall. On a phone each market is one bar, and pressing it opens its tiles under it, one market at a time. On a
 * laptop every tile shows at once, with what changed beside it. The day and the counts all come from `world`.
 */
export function WorldWall({ world }: { world: World }) {
  const [frame, setFrame] = useState<Frame>('w');
  const [book, setBook] = useState<'charts' | 'funds'>('charts');
  const [open, setOpen] = useState<string | null>(null);
  const markets = book === 'charts' ? world.markets : world.fundMarkets;
  const frameName = FRAMES.find(({ value }) => value === frame)!.label;
  const { changed } = world;
  const books = (charts: string, funds: string) => <Segmented label="Charts or funds" value={book} onChange={setBook} options={[{ value: 'charts', label: charts }, { value: 'funds', label: funds }]} />;
  const frames = <Segmented label="Trend shown" value={frame} onChange={setFrame} options={FRAMES} />;
  return (
    <div className="grid gap-[12px] xl:grid-cols-[minmax(0,734fr)_minmax(0,394fr)] xl:items-start xl:gap-[16px]">
      <div className="grid gap-[12px] xl:hidden">
        {books('Charts', 'Funds')}
        {book === 'charts' ? (
          <ListCard label="What changed">
            <HeadlineRow href="/world/changed" title={changed.charts === 0 ? 'Nothing turned today' : `${changed.charts} ${changed.charts === 1 ? 'chart' : 'charts'} changed`} meta={changed.lead ?? undefined} />
          </ListCard>
        ) : null}
        {frames}
      </div>
      <div className="grid gap-[12px] xl:gap-[16px]">
        <section aria-label={`${frameName} trend`} className="terminal-panel rounded-card">
          <div className="hidden px-[16px] pb-[8px] pt-[16px] xl:block">{frames}</div>
          {markets.map((market) => {
            const shown = open === market.key;
            const id = `world-${market.key}`;
            return (
              <div key={market.key} className="border-b border-line px-[16px] xl:border-b-0">
                <button
                  type="button"
                  aria-expanded={shown}
                  aria-controls={id}
                  onClick={() => setOpen(shown ? null : market.key)}
                  className="flex min-h-[52px] w-full items-center gap-[12px] py-[8px] text-left xl:hidden"
                >
                  <MarketBar market={market} frame={frame} />
                  <ChevronDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className={`shrink-0 text-ink-3 transition motion-reduce:transition-none ${shown ? 'rotate-180' : ''}`} />
                </button>
                <div id={id} className={`${shown ? 'grid' : 'hidden'} gap-[8px] pb-[12px] xl:grid`}>
                  {market.groups.map(({ title, part, tiles }) => (
                    <div key={title} className="grid gap-[6px]">
                      {part ? (
                        <div className="xl:hidden">
                          <GroupLabel>{part}</GroupLabel>
                        </div>
                      ) : null}
                      <div className="hidden xl:block">
                        <GroupLabel>{part ? `${market.title}: ${part}` : title}</GroupLabel>
                      </div>
                      <TrendTiles wide label={title} frame={`${frameName.toLowerCase()} trend`} tiles={tiles.map((tile) => asTrend(tile, frame))} />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          <Key />
        </section>
        {book === 'charts' ? (
          <ListCard label="Your stocks">
            <HeadlineRow href="/updates" title="Today's full read" meta="Your stocks, one by one" />
          </ListCard>
        ) : null}
      </div>
      <div className="hidden xl:grid xl:content-start xl:gap-[16px]">
        {books(`${world.charts} charts`, `${world.funds} funds`)}
        {book === 'charts' ? (
          <WhatChanged world={world} />
        ) : (
          <section aria-label="Funds by direction" className="terminal-panel rounded-card pb-[12px]">
            <h2 className="px-[16px] pb-[8px] pt-[12px] text-body font-[650] text-ink">{`${frameName} trend`}</h2>
            <div className="grid gap-[12px] px-[16px]">
              {markets.map((market) => <MarketBar key={market.key} market={market} frame={frame} />)}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
