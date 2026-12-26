'use client';

import { useEffect, useState } from 'react';
import { Target } from 'lucide-react';
import type { DashboardData, SignalRow } from '@/types/scanner';
import { loadLocalHoldings, PORTFOLIO_CHANGED_EVENT } from '@/lib/local-portfolio';
import { loadLocalWatchlist, WATCHLIST_CHANGED_EVENT } from '@/lib/local-watchlist';
import { DataLabel } from '@/components/phone/DataLabel';
import { Action, EmptyState, Notice, PlainRow, TickerRow } from '@/components/ScreenKit';
import { Spark, lineRangeWords, oneScale, percentFromStart } from '@/components/ScreenKitCharts';
import { AskAbout } from '@/components/chat/AskAbout';
import { askOnesToWatch } from '@/components/chat/card-questions';
import { watchFacts } from '@/components/chat/card-facts';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { isStoredRead } from '@/lib/bar-basis';
import { formatNumber, formatSignedPercent } from '@/lib/format';
import { companyLine, moveDayWords, sharedSession } from '@/lib/home-words';
import { isKnown } from '@/lib/score-words';
import { priceText } from '@/lib/ticker-screen';
import type { WatchLines } from '@/lib/watch-lines';
import { onesToWatch, WATCH_SHOWN, type WatchReason } from '@/lib/watch-reasons';
import { ScoreTag } from '@/components/track-record/ScoreLabel';

/** Today's move as the row's second figure: "+1.2% today", "-0.4% on Friday". A move that was not read says so. */
export function dayMove(signal: SignalRow): { text: string; tone: 'up' | 'down' | 'flat' } {
  const move = signal.priceChange1d;
  // A move that was not read is NaN (scanner.ts), never a placeholder 0.
  if (typeof move !== 'number' || !Number.isFinite(move)) return { text: 'Move not read', tone: 'flat' };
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
 * prices did not load, so no reason could be read, it says that instead: a quiet day would be a guess. Where only some names were read
 * on the day's prices, a quiet day says how many were checked and how many could not be. The card
 * is left out only when no real scored row exists yet (examples only, or no scan), where neither state
 * would be true.
 *
 * `lines` are the 30-day closes behind the small line in a row (`readWatchLines`, on the server). A name whose
 * closes could not be read has no line, and the second line says "lines show 30 days" only when one is drawn.
 * Two lines or more share one scale, and it names the ends: "lines show 30 days, -10% to +30%".
 *
 * `sourced` are each name's contract and insider purchase (`readHomeWatchReasons`, on the server), drawn before the
 * reasons from its prices as on the stock page. They are read before Home is drawn, so no row changes height later.
 */
export function SimpleSetups({ data, lines, sourced }: { data: DashboardData; lines?: WatchLines; sourced?: Record<string, readonly WatchReason[]> }) {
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
  const card = (sub: React.ReactNode, children: React.ReactNode) => (
    <SimpleSection title="Ones to watch" icon={Target} group="research" sub={sub} rows={!data.unavailable} chip={<ScoreTag />}>
      {children}
    </SimpleSection>
  );
  if (data.unavailable) return card(undefined, <Notice kind="trouble" headline="The list could not be read just now." lines={['Nothing here has changed.', 'Try again in a minute.']} />);

  const scored = data.signals.filter((signal) => !signal.sample && isKnown(signal.score));
  if (scored.length === 0) return null;
  const { ones, unread } = onesToWatch(data.signals, mine, solo);
  // A row left from the hourly scan was not checked on the day's prices. With none checked, no day can be called quiet.
  const checked = scored.filter((signal) => !isStoredRead(signal, solo)).length;
  const missed = scored.length - checked;
  if (ones.length === 0 && (unread > 0 || checked === 0)) {
    return card(undefined, <Notice kind="trouble" headline="The day's prices did not load just now." lines={['The reasons to watch a name come from them.', 'Try again in a minute.']} link={{ label: 'Open radar', href: '/radar' }} />);
  }
  if (ones.length === 0) {
    // The quiet day: the card is this one block, as the render draws it, so it carries its name for a screen reader.
    return (
      <section aria-label="Ones to watch" className="terminal-panel relative overflow-hidden rounded-panel">
        <EmptyState icon={Target} group="research" line="Nothing new to watch today" second={missed > 0 ? `${formatNumber(checked, 0)} ${checked === 1 ? 'name' : 'names'} checked, ${formatNumber(missed, 0)} more could not be` : undefined} action={<Action quiet href="/radar">Open radar</Action>} />
      </section>
    );
  }
  // "3 today" while the session is open, else the day it closed: "3 on Friday". When the names are from different
  // sessions no one day is claimed, and each row's own move names its day.
  const session = sharedSession(ones.map(({ signal }) => signal));
  const count = `${ones.length} ${session ? (session.open ? 'today' : `on ${session.day}`) : ones.length === 1 ? 'name' : 'names'}`;
  const shown = ones.slice(0, WATCH_SHOWN);
  const lineOf = (symbol: string) => {
    const closes = lines?.[symbol]?.map(({ close }) => close) ?? [];
    return closes.filter((close) => close !== null).length > 1 ? percentFromStart(closes) : null;
  };
  const range = oneScale(shown.map(({ signal }) => lineOf(signal.symbol) ?? undefined));
  // The small line is dropped under 360px wide (Spark), so the words that name its span go with it. They have a row of
  // their own, kept while there is no line: Home draws this card before its lines are read, and the page must not move.
  // Under 375 wide the row says "30 days, -10% to +30%": with "lines show", a scale as long as "-100% to +200%" wrapped.
  const drawn = shown.some(({ signal }) => lineOf(signal.symbol));
  const span = (
    <span data-lines-span aria-hidden={drawn ? undefined : true} className="block first-letter:uppercase max-[359px]:hidden">
      {drawn ? (
        <>
          <span className="max-[374px]:hidden">lines show </span>30 days{range ? <span data-lines-range>{`, ${lineRangeWords(range)}`}</span> : null}
        </>
      ) : (
        '\u00a0'
      )}
    </span>
  );
  const reasonsOf = ({ signal, reasons }: (typeof shown)[number]) => [...(sourced?.[signal.symbol] ?? []), ...reasons];
  const top = shown[0]!;
  return card(<>{count}{span}</>, (
    <>
      {data.mode === 'demo' && <DataLabel kind="sample" phrase="Some of these are examples, not today's" />}
      <ul>
        {shown.map((one) => {
          const { signal } = one;
          const move = dayMove(signal);
          const line = lineOf(signal.symbol);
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
              reasons={reasonsOf(one)}
              spark={line ? <Spark values={line} range={range} /> : undefined}
            />
          );
        })}
        <PlainRow tall chevron name="Open radar" second={`All ${scored.length} names Lyra is watching`} href="/radar" />
      </ul>
      <AskAbout ask={askOnesToWatch(data, top.signal.symbol, watchFacts(top.signal.symbol, reasonsOf(top), top.signal.scoredDay, lines?.[top.signal.symbol]))} />
    </>
  ));
}
