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

const NOT_COUNTED = [['late', 'late'], ['stuck', 'stuck'], ['none', 'not read yet'], ['ok', 'without a trend']] as const;

/** What the arrows add up to when some charts have no trend: how many they count, and why the rest are out. Null when all are in. */
export function countedWords(markets: readonly Market[], frame: Frame): [string, string] | null {
  const tiles = markets.flatMap(({ groups }) => groups.flatMap((group) => group.tiles));
  const out = tiles.filter(({ trends }) => trends[frame] === null);
  if (out.length === 0) return null;
  const why = NOT_COUNTED.filter(([state]) => out.some((tile) => tile.state === state)).map(([, words]) => words);
  const reasons = why.length > 1 ? `${why.slice(0, -1).join(', ')} or ${why[why.length - 1]}` : why[0]!;
  return [`The arrows count ${tiles.length - out.length} of ${tiles.length} charts`, out.length === 1 ? `The other one is ${reasons}` : `The other ${out.length} are ${reasons}`];
}

function Key({ counted }: { counted: [string, string] | null }) {
  return (
    <div className="grid gap-[2px] px-[16px] py-[10px] text-small text-ink-3">
      <p className="flex flex-wrap gap-x-[12px]">
        <span className="text-positive">▲ rising</span>
        <span>▬ flat</span>
        <span className="text-negative-soft">▼ falling</span>
        <span>Direction, not good or bad</span>
      </p>
      {counted?.map((line) => <p key={line}>{line}</p>)}
    </div>
  );
}

/**
 * The wall. On a phone each market is one bar, and pressing it opens its tiles under it, one market at a time. On a
 * laptop every tile shows at once, with what changed beside it. The day and the counts all come from `world`.
 */
export function WorldWall({ world }: { world: World }) {
  const [frame, setFrame] = useState<Frame>('w');
  const [open, setOpen] = useState<string | null>(null);
  const frameName = FRAMES.find(({ value }) => value === frame)!.label;
  const { changed, markets } = world;
  const frames = <Segmented label="Trend shown" value={frame} onChange={setFrame} options={FRAMES} />;
  return (
    <div className="grid gap-[12px] xl:grid-cols-[minmax(0,734fr)_minmax(0,394fr)] xl:items-start xl:gap-[16px]">
      <div className="grid gap-[12px] xl:hidden">
        <ListCard label="What changed">
          <HeadlineRow href="/world/changed" title={changed.charts === 0 ? 'Nothing turned today' : `${changed.charts} ${changed.charts === 1 ? 'chart' : 'charts'} changed`} meta={changed.lead ?? undefined} />
        </ListCard>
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
                      <TrendTiles label={title} frame={`${frameName.toLowerCase()} trend`} tiles={tiles.map((tile) => asTrend(tile, frame))} />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          <Key counted={countedWords(markets, frame)} />
        </section>
        <ListCard label="Your stocks">
          <HeadlineRow href="/updates" title="Today's full read" meta="Your stocks, one by one" />
        </ListCard>
        <ListCard label="More">
          <HeadlineRow href="/world/links" title="How they connect" meta="Which markets move together" />
        </ListCard>
      </div>
      <div className="hidden xl:block">
        <WhatChanged world={world} />
      </div>
    </div>
  );
}
