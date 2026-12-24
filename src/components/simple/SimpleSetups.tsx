'use client';

import { useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import type { DashboardData, SignalRow } from '@/types/scanner';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { isStrongSetup, strongSetups } from '@/lib/strong-setups';
import { DataLabel } from '@/components/phone/DataLabel';
import { Notice, ScoreChip, TickerRow } from '@/components/ScreenKit';
import { AsOfMark } from '@/components/tickers/AsOfMark';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { formatSignedPercent } from '@/lib/format';
import { companyLine, latestSession, moveDayWords } from '@/lib/home-words';
import { byScoreDesc, isKnown } from '@/lib/score-words';
import { priceText, scoreRead } from '@/lib/ticker-screen';

/** Strong setups on names the reader does not already watch, highest score first. */
export function newSetups(data: DashboardData, watched: string[]) {
  const have = new Set(watched);
  return data.signals
    .filter((signal) => !signal.sample && isStrongSetup(signal.status) && isKnown(signal.score) && !have.has(signal.symbol))
    .sort(byScoreDesc)
    .slice(0, 3);
}

/** Today's move as the row's second figure: "+1.2% today", "-0.4% on Friday". A move that was not read says so. */
function dayMove(signal: SignalRow): { text: string; tone: 'up' | 'down' | 'flat' } {
  const move = signal.priceChange1d;
  if (typeof move !== 'number' || !Number.isFinite(move)) return { text: 'Move not read', tone: 'flat' };
  return { text: `${formatSignedPercent(move)} ${moveDayWords([signal])}`, tone: move > 0 ? 'up' : move < 0 ? 'down' : 'flat' };
}

/**
 * What a setup row opens to: the score with its word, and the read in plain sentences, the ticker page's own.
 * The founder, 24 Dec 2026: a row leads with "the stock price ... and the movement", and the score shows
 * "if it's clicked".
 */
function SetupScore({ signal, solo }: { signal: SignalRow; solo: boolean }) {
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-[8px] gap-y-[4px]">
        <ScoreChip score={signal.score} word />
        <span className="text-ink-2">Lyra&apos;s score, out of 100</span>
      </p>
      <AsOfMark open={signal.priceFinal === false} scoredThrough={signal.scoredThrough} className="block" />
      <p className="text-ink-2">{scoreRead(signal, solo).join(' ')}</p>
    </>
  );
}

/**
 * "Setups turning up" on Home. Each row leads with the price and its move; the score is one tap in. With none to add, it says which (home-widgets-extras.html): no strong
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
    // "None on Friday", under the card's own title: the same shape as the count, and no "strong" (the founder,
    // 24 Dec 2026). This replaces the render's "No strong setups today" (home-widgets-extras.html).
    return card(anyStrong ? 'All on your watchlist' : day ? `None ${day}` : 'None in the last scan', null);
  }
  // Every strong setup in the scan, counted as the Daily brief counts them (daily-brief.ts): by the
  // engine's own status, a row kept from the authored sample left out, never just the three rows shown
  // (Lyra-walk, 20 Dec: it read 3 while 17 were strong). The line is the number and the day under the
  // card's own title, "17 on Friday": the founder, 24 Dec 2026, of this card: "the numbers and strong is
  // kind of meaningless".
  const real = data.signals.filter((signal) => !signal.sample);
  const count = watched.length === 0 && day ? `${strongSetups(real, (signal) => signal.status).length} ${day}` : undefined;
  return card(count, (
    <>
      {data.mode === 'demo' && <DataLabel kind="sample" phrase="Some scores are examples, not today's" />}
      <ul>
        {setups.map((signal) => {
          const move = dayMove(signal);
          return (
            <TickerRow
              key={signal.symbol}
              symbol={signal.symbol}
              company={companyLine(data, signal.symbol, signal.companyName)}
              value={priceText(signal, data.mode)}
              sub={move.text}
              subTone={move.tone}
              href={`/tickers/${signal.symbol}`}
              prefetch={false}
              openLabel={`${signal.symbol} score`}
              opened={<SetupScore signal={signal} solo={solo} />}
            />
          );
        })}
      </ul>
    </>
  ));
}
