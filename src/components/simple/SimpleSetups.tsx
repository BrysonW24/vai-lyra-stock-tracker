'use client';

import { useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import type { DashboardData } from '@/types/scanner';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { isStrongSetup, strongSetups } from '@/lib/strong-setups';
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

/**
 * "Setups turning up" on Home. With none to add, it says which (home-widgets-extras.html): no strong
 * setup in the latest session, or every one already on the reader's watchlist. Left out only when no
 * real scored row exists yet (examples only, or no scan), where neither line would be true.
 */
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
  const session = latestSession(data);
  // The same day words as the count: "today" while the session is open, else "on Friday".
  const day = session ? (session.open ? 'today' : `on ${session.day}`) : null;
  if (setups.length === 0) {
    if (!data.signals.some((signal) => !signal.sample && isKnown(signal.score))) return null;
    const anyStrong = newSetups(data, []).length > 0;
    return card(anyStrong ? 'All on your watchlist' : day ? `No strong setups ${day}` : 'No strong setups in the last scan', null);
  }
  // Every strong setup in the scan, counted as the Daily brief counts them (daily-brief.ts): by the
  // engine's own status, a row kept from the authored sample left out, never just the three rows shown
  // (Lyra-walk, 20 Dec: it read 3 while 17 were strong).
  const real = data.signals.filter((signal) => !signal.sample);
  const count = watched.length === 0 && day ? `${strongSetups(real, (signal) => signal.status).length} strong ${day}` : undefined;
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
