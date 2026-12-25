'use client';

import { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import type { DashboardData } from '@/types/scanner';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT, type LocalWatchItem } from '@/lib/local-watchlist';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { DataLabel } from '@/components/phone/DataLabel';
import { ListRow } from '@/components/phone/ListRow';
import { Notice, TickerRow } from '@/components/ScreenKit';
import { AsOfMark } from '@/components/tickers/AsOfMark';
import { AskAbout } from '@/components/chat/AskAbout';
import { askNamesYouWatch } from '@/components/chat/card-questions';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { companyLine } from '@/lib/home-words';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';

/** Home shows three at most (home-widgets-money.html); the watchlist page has the rest. */
const SHOWN = 3;

/**
 * "Names you watch" on Home: each name with its company, its sector and Lyra's score, strongest first.
 * Prices and the reader's own levels are on the Watchlist page. A name Lyra does not score says so.
 *
 * Solo keeps the watchlist in this browser, so this is a client component: nothing is stated before
 * this device's list has been read.
 */
export function SimpleWatching({ data, sample = false }: { data: DashboardData; /** Look around's sample names, not the reader's. */ sample?: boolean }) {
  const soloMode = data.mode === 'solo' ? true : data.mode === 'supabase' ? false : !isSupabaseConfigured();
  /** This device's watchlist; null until it has been read. */
  const [items, setItems] = useState<LocalWatchItem[] | null>(null);

  useEffect(() => {
    if (!soloMode) return;
    const sync = () => setItems(loadLocalWatchlist());
    sync();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
  }, [soloMode]);

  const card = (sub: string | undefined, children?: React.ReactNode) => (
    <SimpleSection title={sample ? 'Sample watchlist' : 'Names you watch'} icon={Eye} href="/watchlist" linkLabel="Open watchlist" sub={sub} rows={!data.unavailable}>
      {children}
    </SimpleSection>
  );

  if (soloMode && items === null) {
    return card(undefined, (
      <div aria-busy="true">
        <ul>
          <ListRow title="" loading />
        </ul>
        <span className="sr-only">Loading your watchlist</span>
      </div>
    ));
  }
  if (data.unavailable) return card(undefined, <Notice kind="trouble" headline="Your names did not load." lines={['This is not an empty list.']} />);

  const signals = new Map(data.signals.map((signal) => [signal.symbol, signal]));
  const symbols = soloMode ? (items ?? []).map((item) => item.symbol) : data.watchlist.map((row) => row.symbol);
  if (symbols.length === 0) return card('No names yet');

  // Strongest first: highest score at the top. A name with no real score keeps its place in the list,
  // after every scored one. sort is stable, so equal scores keep the reader's own order.
  const scoreOf = (symbol: string) => {
    const signal = signals.get(symbol);
    return signal && !signal.sample && Number.isFinite(signal.score) ? signal.score : null;
  };
  const shown = [...symbols]
    .sort((a, b) => {
      const sa = scoreOf(a);
      const sb = scoreOf(b);
      if (sa === null || sb === null) return (sa === null ? 1 : 0) - (sb === null ? 1 : 0);
      return sb - sa;
    })
    .slice(0, SHOWN);
  return card(undefined, (
    <>
      {data.mode === 'demo' && !soloMode && <DataLabel kind="sample" phrase="Example names, not yours" />}
      <ul>
        {shown.map((symbol) => {
          const signal = signals.get(symbol);
          // Only a real read is a score: an authored sample row is not one.
          const scored = signal && !signal.sample && Number.isFinite(signal.score) ? signal : null;
          const company = signal?.companyName ?? data.watchlist.find((row) => row.symbol === symbol)?.companyName ?? symbol;
          return (
            <TickerRow
              key={symbol}
              symbol={symbol}
              company={companyLine(data, symbol, company)}
              score={scored?.score}
              word={Boolean(scored)}
              value={scored ? undefined : 'Not scored'}
              note={scored ? <AsOfMark open={scored.priceFinal === false} scoredThrough={scored.scoredThrough} /> : undefined}
              href={`/tickers/${symbol}`}
              prefetch={false}
            />
          );
        })}
      </ul>
      {/* The chip on a row is the score, so the card says what the score is worth. */}
      {shown.some((symbol) => { const signal = signals.get(symbol); return Boolean(signal && !signal.sample && Number.isFinite(signal.score)); }) && <ScoreLabel />}
      {symbols.length > shown.length && <p className="py-1 text-xs text-ink-3">+{symbols.length - shown.length} more on your watchlist</p>}
      <AskAbout ask={askNamesYouWatch(data)} />
    </>
  ));
}
