'use client';

import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { RowActions, TextAction, kitLabelClass } from '@/components/ScreenKit';
import { ChartKeys, ChartOutline, DatesLine, seriesSlots } from '@/components/ScreenKitCharts';
import { Sentences } from '@/components/Sentences';
import { dividendSource, useHoldingActions } from '@/components/portfolio/DividendsPanel';
import { dividendsComing, type DividendsComingInput } from '@/lib/portfolio-dividends';
import { namesBySize } from '@/lib/portfolio-lines';
import { requestPortfolioFrame } from '@/lib/request-portfolio-frame';

/** A broker file can bring thirty holdings: the soonest are listed, and the rest are one tap away. Every date keeps its dot. */
const SHOWN = 6;

const Words = ({ words }: { words: string[] }) => <Sentences plain headline={words[0]!} lines={words.slice(1)} />;

/**
 * "Dividends coming" (portfolio-v3.html, frame 1e): a dot for each date in the next three months, in its holding's
 * colour from the first card. The dates and amounts are an estimate from last year's, and the card says so. It reads
 * the dividends the figures above already asked for. What it says is worked out in `@/lib/portfolio-dividends`.
 */
export function DividendsComingCard({ holdings, account, currencies, into }: Pick<DividendsComingInput, 'holdings' | 'currencies' | 'into'> & { account: boolean }) {
  // Lyra no longer follows a retired name, so nothing is expected of it. The read is for every holding, as the figures
  // above ask for it, so the two share one.
  const held = useMemo(() => holdings.filter((holding) => !holding.retired), [holdings]);
  const actions = useHoldingActions(holdings, account);
  const [market, setMarket] = useState<{ rate: number | null } | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let live = true;
    // The day's rate orders a book in two currencies, and the order gives the colours: the first card's own way.
    void requestPortfolioFrame().then((read) => {
      if (live) setMarket({ rate: read?.audPerUsd ?? null });
    });
    return () => {
      live = false;
    };
  }, []);
  // Every holding takes its place in the order, a retired one too, so a colour here is the colour above.
  const slots = useMemo(() => seriesSlots(namesBySize(holdings, market?.rate ?? null)), [holdings, market]);
  if (held.length === 0) return null;

  const reading = actions === 'loading' || market === null;
  let body: ReactNode;
  if (reading) {
    body = (
      <div className="mt-[12px]">
        <ChartOutline />
        <span className="sr-only">Reading dividends</span>
      </div>
    );
  } else if (actions === null) {
    body = <p className="mt-[2px] text-xs text-ink-3">Dividends could not be read just now.</p>;
  } else {
    const { words, dots, ticks, keys, label, notes } = dividendsComing({ holdings: held, actions, currencies, into, slotOf: (symbol) => slots.get(symbol) ?? 'other' });
    const source = dividendSource(Object.fromEntries(held.map(({ symbol }) => [symbol, actions[symbol] ?? null])));
    body = (
      <>
        <p className="mt-[2px] text-xs text-ink-3"><Words words={words} /></p>
        {dots.length > 0 ? (
          <div className="mt-[12px]">
            <DatesLine dots={dots} ticks={ticks} label={label} />
            <ChartKeys keys={all ? keys : keys.slice(0, SHOWN)} label="Dividends by holding" />
            {keys.length > SHOWN ? (
              <RowActions>
                <TextAction label={all ? 'Show fewer' : `Show all ${keys.length}`} ariaLabel={all ? 'Show fewer dividends' : `Show all ${keys.length} holdings with a dividend coming`} onClick={() => setAll(!all)} />
              </RowActions>
            ) : null}
          </div>
        ) : null}
        {notes.length > 0 ? <p className="mt-[8px] text-xs text-ink-3"><Words words={notes} /></p> : null}
        {source ? <p className="mt-[8px] text-xs text-ink-3">{source}</p> : null}
      </>
    );
  }
  return (
    <section className="terminal-panel rounded-panel p-4" aria-label="Dividends coming" aria-busy={reading || undefined}>
      <h2 className={kitLabelClass}>Dividends coming</h2>
      {body}
    </section>
  );
}
