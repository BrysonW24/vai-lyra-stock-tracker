'use client';

import { kitLabelClass } from '@/components/ScreenKit';
import { HoldingTiles, TilesOutline } from '@/components/ScreenKitCharts';
import { Sentences } from '@/components/Sentences';
import type { BookLines } from '@/components/portfolio/useBookLines';
import { tilesCard, type TilesInput } from '@/lib/portfolio-tiles';
import { uniqueNames } from '@/lib/portfolio-totals';

/**
 * A small chart for each holding, as portfolio-v3.html draws it (approved by the founder, 24 Dec 2026). The tiles
 * follow the period picked on the first card and keep each holding's colour from it. What each says is worked out in
 * `@/lib/portfolio-tiles`; this places kit pieces.
 */
export function HoldingTilesCard({ holdings, lines, ...how }: { lines: BookLines } & Pick<TilesInput, 'holdings' | 'moveOf' | 'whenOf' | 'companyOf' | 'hrefOf'>) {
  if (holdings.length === 0) return null;
  const { words, tiles } = tilesCard({ holdings, ...how, order: lines.slots.keys(), closes: lines.closes, span: lines.span, slotOf: (symbol) => lines.slots.get(symbol) ?? 'other' });
  return (
    <section className="terminal-panel rounded-panel p-4" aria-label="Your holdings" aria-busy={lines.readingCloses || undefined} data-holding-tiles={lines.span}>
      <h2 className={kitLabelClass}>Your holdings</h2>
      {lines.readingCloses ? (
        <div className="mt-[12px]">
          <TilesOutline count={Math.min(uniqueNames(holdings).length, 6)} />
          <span className="sr-only">Reading the daily prices</span>
        </div>
      ) : (
        <>
          <p className="mt-[2px] text-xs text-ink-3">
            <Sentences plain headline={words[0]!} lines={words.slice(1)} />
          </p>
          <div className="mt-[12px]">
            <HoldingTiles tiles={tiles} label="A small chart for each holding" />
          </div>
        </>
      )}
    </section>
  );
}
