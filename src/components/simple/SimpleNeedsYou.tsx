'use client';

import { BellRing } from 'lucide-react';
import type { PortfolioHolding, SignalRow, WatchlistRow } from '@/types/scanner';
import { DataLabel } from '@/components/phone/DataLabel';
import { Notice, TickerRow } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { buildNeedsYou } from '@/lib/today';
import { useOneNameLimit } from '@/lib/use-one-name-limit';

/** Home shows this many; the Portfolio page has the rest. */
const SHOWN = 3;

/**
 * "Needs you" on Home: the facts /today used to list first, from the same function (lib/today.ts) - a price level
 * reached, a holding past the loss line, over the size limit, a setup that broke, rising risk - one row per name,
 * each stating what happened and never what to do. With nothing reached and nothing left out it draws no card at
 * all; with only the closest saved level or a gap in the figures it says that in one quiet line. It is the
 * reader's own book, so it waits for Solo's device book to be read, and an example book is labelled as one.
 */
export function SimpleNeedsYou({
  mode,
  unavailable = false,
  reading = false,
  holdings,
  watchlist,
  watchedSymbols,
  signals,
  riskComfort,
  maxPositionPct,
  nowIso,
}: {
  mode: 'demo' | 'solo' | 'supabase';
  unavailable?: boolean;
  /** Solo's book on this device has not been read yet: nothing is said about it. */
  reading?: boolean;
  holdings: PortfolioHolding[];
  watchlist: WatchlistRow[];
  watchedSymbols: string[];
  signals: SignalRow[];
  riskComfort?: string | null;
  maxPositionPct?: number | null;
  /** The server's clock, so the first paint and the browser agree on "today". */
  nowIso: string;
}) {
  // A visitor looking around answered setup on this device, and the trade check on Portfolio reads that answer too.
  const limit = useOneNameLimit(maxPositionPct, mode === 'demo');
  const card = (sub: string | undefined, children?: React.ReactNode, label?: React.ReactNode) => (
    <SimpleSection title="Needs you" icon={BellRing} href="/portfolio" linkLabel="Open portfolio" sub={sub} label={label} rows={Boolean(children)}>
      {children}
    </SimpleSection>
  );
  if (reading) return null;
  if (unavailable) return card(undefined, <Notice kind="trouble" headline="Your book did not load." lines={['Nothing is said about it until it does.']} />);

  const needs = buildNeedsYou({
    mode,
    holdings,
    watchlist,
    watchedSymbols,
    signals,
    events: [],
    calendarSource: 'sample',
    riskComfort,
    maxPositionPct: limit.own ? limit.pct : null,
    now: new Date(nowIso),
  });
  if (needs.empty) return null;
  if (needs.items.length === 0 && !needs.closestLevel && !needs.note) return null;

  const companies = new Map(signals.map((signal) => [signal.symbol, signal.companyName]));
  const shown = needs.items.slice(0, SHOWN);
  const more = needs.items.length - shown.length;
  // "Nothing reached" is claimed only when every figure behind it has loaded and none was left out.
  const sub = needs.checking ? 'Still checking' : needs.items.length > 0 ? `${needs.items.length} reached` : needs.note ? undefined : 'Nothing reached';
  return card(
    sub,
    <>
      {shown.length > 0 ? (
        <ul data-needs>
          {shown.map((item) => (
            <TickerRow
              key={`${item.symbol}-${item.text}`}
              symbol={item.symbol}
              company={companies.get(item.symbol) && companies.get(item.symbol) !== item.symbol ? companies.get(item.symbol) : undefined}
              facts={[{ text: item.text }]}
              href={`/tickers/${item.symbol}`}
              prefetch={false}
            />
          ))}
        </ul>
      ) : null}
      {more > 0 ? <p className="py-1.5 text-xs text-ink-3" data-needs-more>{`And ${more} more on your portfolio.`}</p> : null}
      {needs.closestLevel ? <p className="py-1.5 text-xs text-ink-3" data-closest-level>{`Closest saved level: ${needs.closestLevel}`}</p> : null}
      {needs.note ? <p className="py-1.5 text-xs text-ink-3" data-needs-note>{needs.note}</p> : null}
    </>,
    mode === 'demo' ? <DataLabel kind="sample" phrase="Example names, not yours" /> : undefined,
  );
}
