'use client';

import { FlaskConical } from 'lucide-react';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Action, EmptyState, ListCard, TickerRow, kitLabelClass } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';
import type { PretendTradesReply } from '@/app/api/trading/pretend-trades/route';
import { moneyNamed } from '@/lib/money-named';
import { tradeCurrency } from '@/lib/symbols';
import type { Level, Move, PretendCounts, PretendTrade, ResultStep } from '@/lib/trading/pretend-trades';

/**
 * A person's own pretend trades on Track Record, as practice-track-record-pretend-trades-v3-logos.html draws
 * them: how each share did against simply holding the index over the same days. Its own card, because Lyra's
 * signals are measured another way and the two are never added together. Counts only: no average and no share
 * of wins at any number of trades. Newest first and never sorted by result, so a loss is as easy to see as a win.
 */

/** The row's own address: "See it in Track Record" ends here, with no stock and no person named in it. */
export const PRETEND_TRADES_ID = 'pretend-trades';

/** One trade's own page. */
export const didItPayHref = (id: string): string => `/track-record/trade/${encodeURIComponent(id)}`;

export type PretendTradesState = PretendTradesReply | { state: 'loading' };

/** A read that has said nothing for this long has failed, and can be tried again. */
const READ_WAIT_MS = 20_000;

/** The signed-in person's own read. Not asked for at all when `mine` is false: a visitor has none. */
export function usePretendTrades(mine: boolean): { read: PretendTradesState; retry: () => void } {
  const [attempt, setAttempt] = useState(0);
  const [read, setRead] = useState<PretendTradesState>({ state: mine ? 'loading' : 'signed_out' });
  useEffect(() => {
    if (!mine) return;
    let alive = true;
    fetch('/api/trading/pretend-trades', { cache: 'no-store', signal: AbortSignal.timeout(READ_WAIT_MS) })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`pretend trades ${response.status}`))))
      .then((reply: PretendTradesReply) => {
        if (!alive) return;
        // A ready reply is drawn only whole: its trades and the count of them. Part of one is a failed read.
        const whole = reply?.state === 'ready' && Array.isArray(reply.trades) && typeof reply.counts?.kept === 'number' && reply.counts.kept === reply.trades.length;
        const known = reply?.state === 'none' || reply?.state === 'signed_out' || whole;
        setRead(known ? reply : { state: 'failed' });
      })
      .catch(() => alive && setRead({ state: 'failed' }));
    return () => {
      alive = false;
    };
  }, [mine, attempt]);
  const retry = useCallback(() => {
    setRead({ state: 'loading' });
    setAttempt((value) => value + 1);
  }, []);
  return { read, retry };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_MS = 86_400_000;

/** "23 Nov", or "23 Nov 2025" once it is far enough from today to be read as the wrong year. */
export function dayOf(iso: string, now: Date, weekday = false): string {
  const at = new Date(`${iso}T12:00:00Z`);
  const year = Math.abs(at.getTime() - now.getTime()) > 300 * DAY_MS ? ` ${at.getUTCFullYear()}` : '';
  return `${weekday ? `${WEEKDAYS[at.getUTCDay()]} ` : ''}${at.getUTCDate()} ${MONTHS[at.getUTCMonth()]}${year}`;
}

type Tone = 'up' | 'down' | 'flat';
const TONE: Record<Tone, string> = { up: 'text-positive', down: 'text-negative-soft', flat: 'text-ink-2' };

/** A move to one place, rounded as `sideOfIndex` rounds it, so the words and the counts always agree. Never "-0.0%". */
export function moveWords(pct: number): { text: string; tone: Tone } {
  const value = Number(pct.toFixed(1)) || 0;
  return { text: `${value > 0 ? '+' : ''}${value.toFixed(1)}%`, tone: value > 0 ? 'up' : value < 0 ? 'down' : 'flat' };
}

const indexWords = (move: Move): string => (move.indexPct === null ? 'No index price' : `Index ${moveWords(move.indexPct).text}`);

const INDEX_NAMES: Record<string, string> = { QQQ: 'Nasdaq-100', 'STW.AX': 'ASX 200' };

/** "the Nasdaq-100 fund", or both when the trades are in two markets. "the index" when none is kept. */
export function indexNames(trades: readonly { indexSymbol: string | null }[]): string {
  const names = Object.keys(INDEX_NAMES).filter((symbol) => trades.some((trade) => trade.indexSymbol === symbol)).map((symbol) => INDEX_NAMES[symbol]);
  return names.length ? `the ${names.join(' or ')} fund` : 'the index';
}

const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
const ideas = (n: number): string => `${n} idea${n === 1 ? '' : 's'}`;

/** "2 ahead, 2 behind" and what it leaves out, so the counts always add up to the ideas kept. */
export function countWords(counts: PretendCounts): { lead: string; note: string } {
  const compared = counts.ahead + counts.behind + counts.level;
  const left = [
    { n: counts.noResult, what: 'no result yet' },
    { n: counts.noIndex, what: 'no index price' },
  ].filter((each) => each.n > 0);
  if (left.length === 1 && compared === 0) {
    return { lead: counts.noResult > 0 ? 'No result yet' : 'No index price to compare with', note: `You have kept ${ideas(counts.kept)}.` };
  }
  const lead = compared === 0 ? 'Nothing to compare yet' : `${counts.ahead} ahead, ${counts.behind} behind${counts.level > 0 ? `, ${counts.level} level` : ''}`;
  const rest = left
    .map(({ n, what }, position) => {
      const count = NUMBERS[n] ?? String(n);
      return `${position === 0 ? count : count.toLowerCase()} ${n === 1 ? 'has' : 'have'} ${what}`;
    })
    .join(', ');
  return { lead, note: `Of ${ideas(counts.kept)} you have kept.${rest ? ` ${rest}.` : ''}` };
}

/** The line under a stock with no result: when its first one is due, or that it has not been read. */
function waitingWords(steps: ResultStep[], now: Date): string {
  const [first] = steps;
  if (first.state === 'not_read') return `${first.days}-day result not read yet`;
  // Its day has come and the nightly read has not: that day is not named as still ahead.
  if (first.late && first.dueOn) return `${first.days}-day result due since ${dayOf(first.dueOn, now)}`;
  return first.dueOn ? `First result due ${dayOf(first.dueOn, now)}` : `First result after ${first.days} trading days`;
}

/** One line of an opened stock: what it is, then a move beside the index, or a few quiet words. */
function Line({ name, move = null, words }: { name: string; move?: Move | null; words?: string }) {
  const own = move ? moveWords(move.pct) : null;
  return (
    <li className="flex min-h-[40px] items-center justify-between gap-[12px] border-b border-line last:border-b-0">
      <span className="min-w-0 text-ink-2">{name}</span>
      <span className="shrink-0 text-right">
        {move && own ? (
          <>
            <span className={`font-mono font-semibold tabular-nums ${TONE[own.tone]}`}>{own.text}</span>{' '}
            <span className="ml-[4px] text-xs text-ink-3">{indexWords(move)}</span>
          </>
        ) : (
          <span className="text-xs text-ink-3">{words}</span>
        )}
      </span>
    </li>
  );
}

/** A stop or target, only once a day has been checked: with none, there is nothing true to say about it. */
function LevelLine({ name, level, money, now }: { name: string; level: Level | null; money: (value: number) => string; now: Date }) {
  if (!level?.checkedTo) return null;
  return (
    <Line
      name={`${name} ${money(level.price)}`}
      words={level.reachedOn ? `Reached ${dayOf(level.reachedOn, now)}` : `Not reached by ${dayOf(level.checkedTo, now)}`}
    />
  );
}

export function stepWords(step: ResultStep, now: Date): string {
  if (step.state === 'not_read') return 'Not read yet';
  if (step.late && step.dueOn) return `Due since ${dayOf(step.dueOn, now)}`;
  return step.dueOn ? `Due ${dayOf(step.dueOn, now)}` : 'Not due yet';
}

function IdeaRow({ trade, now }: { trade: PretendTrade; now: Date }) {
  const { latest } = trade;
  const money = (value: number) => moneyNamed(value, trade.currency ?? tradeCurrency(trade.symbol));
  const paid = trade.boughtPrice === null ? 'No price' : money(trade.boughtPrice);
  const result = latest ? moveWords(latest.pct) : null;
  return (
    <TickerRow
      symbol={trade.symbol}
      company={latest ? `${latest.days} days from ${dayOf(trade.countedFrom, now)}` : waitingWords(trade.steps, now)}
      value={result ? result.text : paid}
      tone={result?.tone}
      // Once sold, the figure above is the share's since the buy and no longer theirs to gain, so the row says it was sold.
      sub={latest ? (trade.sold ? `Sold ${dayOf(trade.sold.on, now)}` : indexWords(latest)) : `Bought ${dayOf(trade.boughtOn, now)}`}
      opened={
        <ul aria-label={`${trade.symbol} pretend trade`}>
          <Line name={`Bought ${dayOf(trade.boughtOn, now, true)}`} words={paid} />
          {/* A buy before the open is at the last close, so the price can be from the session before. */}
          {trade.countedFrom !== trade.boughtOn ? <Line name="Price from" words={dayOf(trade.countedFrom, now, true)} /> : null}
          <li className="border-b border-line py-[10px]">
            {/* An empty kept list says only that no tags were shown: the sheet shows none for a name that is not a strong setup, or a row read on hourly bars. */}
            <span className="block text-xs text-ink-3">{trade.lyraReasons?.tags.length ? `Lyra's scan showed, ${dayOf(trade.lyraReasons.day, now, true)}` : "Lyra's reasons"}</span>
            <span className="block break-words text-ink-2">
              {trade.lyraReasons ? trade.lyraReasons.tags.join(', ') || 'No tags were shown' : 'No reason kept'}
            </span>
          </li>
          {trade.reason ? (
            <li className="border-b border-line py-[10px]">
              <span className="block text-xs text-ink-3">Your reason</span>
              <span className="block break-words text-ink-2">{trade.reason}</span>
            </li>
          ) : null}
          {/* The result in the row above is not said twice. A sold trade's row gives its sale, so its index is here. */}
          {trade.steps
            .filter((step) => trade.sold || step.days !== latest?.days)
            .map((step) => (
              <Line key={step.days} name={`After ${step.days} days`} move={step.move} words={stepWords(step, now)} />
            ))}
          {trade.sold ? <Line name={`Sold ${dayOf(trade.sold.on, now, true)}`} move={trade.sold.move} words={trade.sold.splitsUnread ? 'Not known' : 'No price'} /> : null}
          <LevelLine name="Target" level={trade.target} money={money} now={now} />
          <LevelLine name="Stop" level={trade.stop} money={money} now={now} />
          {/* The same trade as a picture, on its own page. The address holds the trade's id: no stock and no person. */}
          <li className="pb-[4px] pt-[8px]">
            <Action quiet href={didItPayHref(trade.id)}>
              Did it pay?
            </Action>
          </li>
        </ul>
      }
    />
  );
}

/** The closed row's line, kept while it is open. */
function rowWords(read: PretendTradesState): string {
  if (read.state === 'ready') return `${ideas(read.counts.kept)} kept`;
  return read.state === 'loading' ? 'Reading your trades' : read.state === 'failed' ? 'Could not be read' : read.state === 'signed_out' ? 'Sign in to see them' : 'None kept yet';
}

/**
 * The card. Nothing is drawn for a visitor, or on a site with no accounts: a pretend trade is only kept on an
 * account. `mine` is for someone who was signed in when the page was drawn: when that has ended since, the card says
 * so and never just goes. A link to its address opens the row and brings it into view, on arrival and when the hash changes.
 */
export function PretendTradesCard({ read, onRetry, mine = false, now = new Date() }: { read: PretendTradesState; onRetry: () => void; mine?: boolean; now?: Date }) {
  const drawn = mine || read.state !== 'signed_out';
  useEffect(() => {
    if (!drawn) return;
    const reveal = () => {
      if (window.location.hash !== `#${PRETEND_TRADES_ID}`) return;
      const card = document.getElementById(PRETEND_TRADES_ID);
      const row = card?.querySelector('details');
      if (!card || !row) return;
      row.open = true;
      card.scrollIntoView({ block: 'start' });
    };
    reveal();
    window.addEventListener('hashchange', reveal);
    return () => window.removeEventListener('hashchange', reveal);
  }, [drawn]);

  if (!drawn) return null;

  let inside: ReactNode;
  if (read.state === 'ready') {
    const { lead, note } = countWords(read.counts);
    inside = (
      <>
        <p className={`mt-[12px] ${kitLabelClass}`}>Against {indexNames(read.trades)}, same days</p>
        <p className="mt-[2px] text-title font-bold leading-tight text-ink">{lead}</p>
        <p className="mt-[2px] text-xs text-ink-3">{note}</p>
        <ul aria-label="Your pretend trades, newest first" className="mt-[12px] border-y border-line">
          {read.trades.map((trade) => (
            <IdeaRow key={trade.id} trade={trade} now={now} />
          ))}
        </ul>
        <p className="pt-[12px] text-xs text-ink-3">Price moves only, from Yahoo Finance, before dividends and fees.</p>
      </>
    );
  } else if (read.state === 'loading') {
    inside = (
      <div role="status" aria-label="Reading your trades" className="grid gap-[12px]">
        {[1, 2, 3, 4].map((row) => (
          <span key={row} aria-hidden data-skeleton className={`block h-[44px] ${SKELETON}`} />
        ))}
      </div>
    );
  } else if (read.state === 'failed') {
    inside = (
      <EmptyState
        line="Your pretend trades could not be read"
        second="Nothing is lost, and the score test is not affected."
        action={<Action quiet onClick={onRetry}>Try again</Action>}
      />
    );
  } else if (read.state === 'signed_out') {
    inside = <EmptyState line="You are signed out" second="Sign in to see your pretend trades." action={<Action href="/auth/login">Sign in</Action>} />;
  } else {
    inside = (
      <EmptyState
        line="No pretend trades yet"
        second="Try one with pretend money, and its first result shows here after 5 trading days."
        action={<Action href="/radar">Find an idea to try</Action>}
      />
    );
  }

  return (
    <div id={PRETEND_TRADES_ID} className="scroll-mt-24">
      <ListCard label="Your pretend trades">
        <OpeningRow name="Your pretend trades" second={rowWords(read)} secondStays icon={FlaskConical} group="practice" chevron="right">
          {inside}
        </OpeningRow>
      </ListCard>
    </div>
  );
}
