'use client';

import { useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import type { DashboardData } from '@/types/scanner';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { isStrongSetup } from '@/lib/strong-setups';
import { DataLabel } from '@/components/phone/DataLabel';
import { Notice, TickerRow } from '@/components/ScreenKit';
import { AsOfMark } from '@/components/tickers/AsOfMark';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { companyLine, latestSession } from '@/lib/home-words';
import { byScoreDesc, isKnown } from '@/lib/score-words';

/** Strong setups on names the reader does not already watch, highest score first. */
export function newSetups(data: DashboardData, watched: string[]) {
  const have = new Set(watched);
  return data.signals
    .filter((signal) => !signal.sample && isStrongSetup(signal.status) && isKnown(signal.score) && !have.has(signal.symbol))
    .sort(byScoreDesc)
    .slice(0, 3);
}

/** "Setups turning up" on Home. Left out when there is none to add to what the reader watches. */
export function SimpleSetups({ data }: { data: DashboardData }) {
  const solo = data.mode === 'solo';
  const [local, setLocal] = useState<string[] | null>(null);
  useEffect(() => {
    if (!solo) return;
    const sync = () => setLocal(loadLocalWatchlist().map((item) => item.symbol));
    sync();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    return () => window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
  }, [solo]);

  const watched = solo ? local : data.watchlist.map((row) => row.symbol);
  if (watched === null) return null;
  const card = (sub: string | undefined, children: React.ReactNode) => (
    <SimpleSection title="Setups turning up" icon={Target} group="research" href="/radar" linkLabel="Open radar" sub={sub} rows={!data.unavailable}>
      {children}
    </SimpleSection>
  );
  if (data.unavailable) return card(undefined, <Notice kind="trouble" headline="Scores are unavailable just now." />);

  const setups = newSetups(data, watched);
  if (setups.length === 0) return null;
  const session = latestSession(data);
  const count = watched.length === 0 && session ? `${setups.length} strong ${session.open ? 'today' : `on ${session.day}`}` : undefined;
  return card(count, (
    <>
      {data.mode === 'demo' && <DataLabel kind="sample" phrase="Some scores are examples, not today's" />}
      <ul>
        {setups.map((signal) => (
          <TickerRow
            key={signal.symbol}
            symbol={signal.symbol}
            company={companyLine(data, signal.symbol, signal.companyName)}
            score={signal.score}
            word
            note={<AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} />}
            href={`/tickers/${signal.symbol}`}
            prefetch={false}
          />
        ))}
      </ul>
    </>
  ));
}
