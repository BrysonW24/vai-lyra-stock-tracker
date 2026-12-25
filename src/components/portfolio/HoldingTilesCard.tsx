'use client';

import { useEffect, useMemo, useState } from 'react';
import { RowActions, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { HoldingTiles, TilesOutline, seriesSlots } from '@/components/ScreenKitCharts';
import { Sentences } from '@/components/Sentences';
import { namesBySize, rangeFor, type ClosesBySymbol } from '@/lib/portfolio-lines';
import { tilesCard, type TilesInput } from '@/lib/portfolio-tiles';
import { holdingsKey } from '@/lib/request-holding-actions';
import { requestHoldingCloses } from '@/lib/request-holding-closes';
import { requestPortfolioFrame } from '@/lib/request-portfolio-frame';

/** A broker file can bring thirty holdings: the largest are drawn, and the rest are one tap away. */
const SHOWN = 6;

/**
 * A small chart for each holding, as portfolio-v3.html draws it (approved by the founder, 24 Dec 2026). The tiles
 * follow the period picked on the first card and keep each holding's colour from it. Both cards ask for the same
 * prices, which are read once. What each tile says is worked out in `@/lib/portfolio-tiles`; this places kit pieces.
 */
export function HoldingTilesCard({ holdings, span, title, says, whole = false, ...how }: Omit<TilesInput, 'order' | 'closes' | 'slotOf'> & {
  /** The card's name where it asks something, as setup's "Are these right?" does. */
  title?: string;
  /** Said in place of the first words over the lines. */
  says?: string;
  /** Every tile from the start, where each one is there to be checked. */
  whole?: boolean;
}) {
  const held = holdingsKey(holdings);
  const range = rangeFor(span);
  const wanted = `${range}:${held}`;
  const [read, setRead] = useState<{ wanted: string; closes: ClosesBySymbol | null; rate: number | null } | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    if (!held) return undefined;
    let live = true;
    // The day's rate orders a book in two currencies, and the order gives the colours: the first card's own way.
    Promise.all([requestHoldingCloses(held, range), requestPortfolioFrame()]).then(([closes, market]) => {
      if (live) setRead({ wanted, closes, rate: market?.audPerUsd ?? null });
    });
    return () => {
      live = false;
    };
  }, [held, range, wanted]);

  const ready = read?.wanted === wanted ? read : null;
  const slots = useMemo(() => seriesSlots(namesBySize(holdings, ready?.rate ?? null)), [holdings, ready]);
  if (holdings.length === 0) return null;
  const names = held.split(',').length;
  const { words, tiles } = tilesCard({ holdings, span, ...how, order: slots.keys(), closes: ready?.closes ?? null, slotOf: (symbol) => slots.get(symbol) ?? 'other' });
  return (
    <section className="terminal-panel rounded-panel p-4" aria-label={title ?? 'Your holdings'} aria-busy={ready ? undefined : true} data-holding-tiles={span}>
      <h2 className={title ? 'text-body font-[650] text-ink' : kitLabelClass}>{title ?? 'Your holdings'}</h2>
      {ready ? (
        <>
          <p className="mt-[2px] text-xs text-ink-3">
            <Sentences plain headline={says && words.length > 1 ? says : words[0]!} lines={words.slice(1)} />
          </p>
          <div className="mt-[12px]">
            <HoldingTiles tiles={all || whole ? tiles : tiles.slice(0, SHOWN)} label="A small chart for each holding" />
          </div>
          {names > SHOWN && !whole ? (
            <RowActions>
              <TextAction label={all ? 'Show fewer' : `Show all ${names}`} ariaLabel={all ? 'Show fewer small charts' : `Show all ${names} small charts`} onClick={() => setAll(!all)} />
            </RowActions>
          ) : null}
          {Object.values(ready.closes ?? {}).some((series) => (series?.closes.length ?? 0) > 0) ? <p className="mt-[8px] text-xs text-ink-3">Daily closes: Yahoo Finance</p> : null}
        </>
      ) : (
        <div className="mt-[12px]">
          <TilesOutline count={whole ? names : Math.min(names, SHOWN)} />
          <span className="sr-only">Reading the daily prices</span>
        </div>
      )}
    </section>
  );
}
