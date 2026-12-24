'use client';

import { useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import type { DashboardData, SignalRow } from '@/types/scanner';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { DataLabel } from '@/components/phone/DataLabel';
import { Action, EmptyState, Notice, PlainRow, TickerRow } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { formatSignedPercent } from '@/lib/format';
import { companyLine, latestSession, moveDayWords } from '@/lib/home-words';
import { isKnown } from '@/lib/score-words';
import { priceText } from '@/lib/ticker-screen';
import { onesToWatch } from '@/lib/watch-reasons';

/** How many names the card lists. The rest are on the radar, one tap from the card's last row. */
const SHOWN = 3;

/** Today's move as the row's second figure: "+1.2% today", "-0.4% on Friday". A move that was not read says so. */
function dayMove(signal: SignalRow): { text: string; tone: 'up' | 'down' | 'flat' } {
  const move = signal.priceChange1d;
  // `dayChangeUnread` marks a placeholder 0 (scanner.ts), which is not a flat day.
  if (signal.dayChangeUnread || typeof move !== 'number' || !Number.isFinite(move)) return { text: 'Move not read', tone: 'flat' };
  return { text: `${formatSignedPercent(move)} ${moveDayWords([signal])}`, tone: move > 0 ? 'up' : move < 0 ? 'down' : 'flat' };
}

/**
 * "Ones to watch" on Home, as home-v3.html draws it (the founder's yes, 24 Dec 2026): each row is the
 * name, its price and the day's move, with the reasons why under it, and a tap on the row opens the
 * stock. The score is not on Home: it is on the stock page, with why. The last row opens the radar,
 * which lists every name Lyra scores. A name with no reason to show is not listed, and neither is
 * one the reader already watches or holds (watch-reasons.ts).
 *
 * A day with none says "Nothing new to watch today" and offers the radar, never an empty box. Where the day's
 * prices did not load, so no reason could be read, it says that instead: a quiet day would be a guess. The card
 * is left out only when no real scored row exists yet (examples only, or no scan), where neither state
 * would be true.
 *
 * Not drawn yet, each for want of a true source on Home: the 30-day small line in a row (no daily
 * closes for a scanned name are read here), so the second line does not say "lines show 30 days"; and
 * the contract and insider reasons (see watch-reasons.ts).
 */
export function SimpleSetups({ data }: { data: DashboardData }) {
  const solo = data.mode === 'solo';
  const [local, setLocal] = useState<string[] | null>(null);
  useEffect(() => {
    if (!solo) return;
    const sync = () => setLocal([...loadLocalWatchlist(), ...loadLocalHoldings()].map((item) => item.symbol));
    sync();
    window.addEventListener(WATCHLIST_CHANGED_EVENT, sync);
    window.addEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    return () => {
      window.removeEventListener(WATCHLIST_CHANGED_EVENT, sync);
      window.removeEventListener(PORTFOLIO_CHANGED_EVENT, sync);
    };
  }, [solo]);

  const mine = solo ? local : [...data.watchlist, ...data.portfolio].map((row) => row.symbol);
  if (mine === null) return null;
  const card = (sub: string | undefined, children: React.ReactNode) => (
    <SimpleSection title="Ones to watch" icon={Target} group="research" sub={sub} rows={!data.unavailable}>
      {children}
    </SimpleSection>
  );
  if (data.unavailable) return card(undefined, <Notice kind="trouble" headline="The list could not be read just now." lines={['Nothing here has changed.', 'Try again in a minute.']} />);

  const scored = data.signals.filter((signal) => !signal.sample && isKnown(signal.score));
  if (scored.length === 0) return null;
  const { ones, unread } = onesToWatch(data.signals, mine, solo);
  if (ones.length === 0 && unread > 0) {
    return card(undefined, <Notice kind="trouble" headline="The day's prices did not load just now." lines={['The reasons to watch a name come from them.', 'Try again in a minute.']} link={{ label: 'Open radar', href: '/radar' }} />);
  }
  if (ones.length === 0) {
    // The quiet day: the card is this one block, as the render draws it, so it carries its name for a screen reader.
    return (
      <section aria-label="Ones to watch" className="terminal-panel relative overflow-hidden rounded-panel">
        <EmptyState icon={Target} group="research" line="Nothing new to watch today" action={<Action quiet href="/radar">Open radar</Action>} />
      </section>
    );
  }
  const session = latestSession(data);
  // "today" while the session is open, else the day it closed: "3 today", "3 on Friday".
  const day = session ? (session.open ? 'today' : `on ${session.day}`) : null;
  return card(day ? `${ones.length} ${day}` : undefined, (
    <>
      {data.mode === 'demo' && <DataLabel kind="sample" phrase="Some of these are examples, not today's" />}
      <ul>
        {ones.slice(0, SHOWN).map(({ signal, reasons }) => {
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
              reasons={reasons}
            />
          );
        })}
        <PlainRow tall chevron name="Open radar" second={`All ${scored.length} names Lyra is watching`} href="/radar" />
      </ul>
    </>
  ));
}
