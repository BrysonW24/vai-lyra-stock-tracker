'use client';

import { useCallback, useEffect, useState, type ComponentProps } from 'react';
import { ProgressTrack, TradeBar } from '@/components/ScreenKitTracks';
import { Action, EmptyState, HeadlineFigure, KeyValueLine, ListCard, SourceLine, Tag, kitLabelClass } from '@/components/ScreenKit';
import { AgainstIndexChart, ChartKeys, PinKeys, type ChartKey, type ChartPin } from '@/components/ScreenKitCharts';
import { PageHeader } from '@/components/ScreenKitForms';
import { SKELETON } from '@/components/phone/Figure';
import type { PretendTradeReply } from '@/app/api/trading/pretend-trades/[id]/route';
import type { TradePricesReply } from '@/lib/trading/did-it-pay-prices';
import { moneyNamed, wholeMoneyNamed } from '@/lib/money-named';
import { isSupabaseConfigured } from '@/lib/supabase/client';
import { tradeCurrency } from '@/lib/symbols';
import { didItPay, drawnLines, type DrawnLines, type PointsAgainst } from '@/lib/trading/did-it-pay';
import type { Level, Move, PretendTrade } from '@/lib/trading/pretend-trades';
import { PRETEND_TRADES_ID, dayOf, indexNames, moveWords, stepWords } from './PretendTrades';

/**
 * "Did it pay?": one pretend trade as its own page, as practice-track-record-did-it-pay-v3.html draws it. The
 * answer first, then what the same money did in the index fund, the share against the fund a trading day at a
 * time, then the idea: the reason tags kept at the buy, what was bought, and the stop and target.
 *
 * One trade is one trade: the page says so, and gives no average, no win rate and no verdict on the reason.
 * A loss is drawn exactly as a win is. Once sold, the reader's own result leads and what the share did after is
 * said apart from it.
 */

type Ready = Extract<PretendTradeReply, { state: 'ready' }>;
export type DidItPayState = PretendTradeReply | { state: 'loading' };
/** The daily prices the picture is drawn from. They come after the trade, so the answer never waits for them. */
export type PricesState = Extract<TradePricesReply, { state: 'ready' }> | { state: 'loading' | 'failed' };

/** Track Record draws the pretend trades card for a signed-in reader only, so anyone else goes back to the page's top. */
const TRACK_RECORD = '/track-record';
const BACK = `${TRACK_RECORD}#${PRETEND_TRADES_ID}`;
const ONE_TRADE = 'One trade cannot show that a reason works.';

/** Where the idea was tried from, in the page's words. Nothing is said of a place the page does not know. */
const CAME_FROM: Record<string, string> = {
  stock_page: 'the stock page',
  radar: 'the radar',
  small_caps: 'small caps',
  ask: 'Ask',
  // Only Test an idea keeps this one: its idea is the evening message's (LoopTry.tsx).
  message: 'Test an idea',
  plan: 'your plan',
  own_idea: 'your own idea',
  goal_card: 'your goal card',
};

/** A read slower than this is told as a failed one. */
const READ_LIMIT_MS = 20_000;

/** Reads one trade once, and again on Try again. A reply that is not a whole one is a failed read. */
export function useDidItPay(id: string): { read: DidItPayState; retry: () => void } {
  const [read, setRead] = useState<DidItPayState>({ state: 'loading' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    fetch(`/api/trading/pretend-trades/${encodeURIComponent(id)}`, { cache: 'no-store', signal: AbortSignal.timeout(READ_LIMIT_MS) })
      .then((response) => response.json() as Promise<PretendTradeReply>)
      .then((reply) => {
        if (!live) return;
        const known = reply?.state === 'not_found' || reply?.state === 'signed_out' || (reply?.state === 'ready' && typeof reply.trade?.id === 'string');
        setRead(known ? reply : { state: 'failed' });
      })
      .catch(() => {
        if (live) setRead({ state: 'failed' });
      });
    return () => {
      live = false;
    };
  }, [id, attempt]);
  const retry = useCallback(() => {
    setRead({ state: 'loading' });
    setAttempt((value) => value + 1);
  }, []);
  return { read, retry };
}

/** Reads the daily prices of one trade, once `wanted`: a trade with no result yet draws no picture, so asks for none. */
export function useTradePrices(id: string, wanted: boolean): PricesState {
  const [prices, setPrices] = useState<PricesState>({ state: 'loading' });
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    fetch(`/api/trading/pretend-trades/${encodeURIComponent(id)}/prices`, { cache: 'no-store', signal: AbortSignal.timeout(READ_LIMIT_MS) })
      .then((response) => response.json() as Promise<TradePricesReply>)
      .then((reply) => {
        if (live) setPrices(reply?.state === 'ready' && reply.share && reply.index ? reply : { state: 'failed' });
      })
      .catch(() => {
        if (live) setPrices({ state: 'failed' });
      });
    return () => {
      live = false;
    };
  }, [id, wanted]);
  return prices;
}

const signed = (points: number): string => `${points > 0 ? '+' : ''}${points.toFixed(1)}`;

/** The three small figures: the share less the fund, in points, at each check. A check still to come gives its day. */
function Points({ points, now }: { points: PointsAgainst[]; now: Date }) {
  return (
    <div>
      <p className={kitLabelClass}>Points against the fund</p>
      <ul aria-label="Points against the fund" className="mt-[4px] flex gap-[12px]">
        {points.map((each) => (
          <li key={each.name} className="min-w-0 flex-1">
            {each.points !== null ? (
              <span className={`block font-mono text-body font-semibold tabular-nums ${each.points > 0 ? 'text-positive' : each.points < 0 ? 'text-negative-soft' : 'text-ink'}`}>
                {signed(each.points)}
              </span>
            ) : (
              <span className="block text-sub text-ink-2">{each.step ? stepWords(each.step, now) : 'No index price'}</span>
            )}
            <span className="block text-xs text-ink-3">{each.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A stop or target with what is known of it. Said as not checked until a day has been, never as not reached. */
function levelWords(level: Level, soldOn: string | null, now: Date): string {
  if (level.reachedOn) return `Reached ${dayOf(level.reachedOn, now)}${soldOn && level.reachedOn > soldOn ? ', after you sold' : ''}`;
  return level.checkedTo ? `Not reached by ${dayOf(level.checkedTo, now)}` : 'Not checked yet';
}

/** What each line is, with the answer's own figure, and the mark for a sale. The fund's is left out when `fundPct` is null. */
function PictureKeys({ symbol, move, fund, fundPct, sold }: { symbol: string; move: Move; fund: string | null; fundPct: number | null; sold: boolean }) {
  const keys: ChartKey[] = [
    { name: symbol, value: moveWords(move.pct).text, slot: 'own' },
    ...(fund && fundPct !== null ? [{ name: fund, value: moveWords(fundPct).text, slot: 'index' as const }] : []),
  ];
  return (
    <div className="mt-[8px] space-y-[4px]">
      <ChartKeys keys={keys} label="Lines in the chart" />
      <PinKeys kinds={sold ? ['sell'] : []} label="Marks on the line" />
    </div>
  );
}

/**
 * Keeps the picture's place while its prices are read, so nothing under it moves when it is drawn. The answer is
 * known by then, so the room is measured by the same keys, unseen, however they wrap: the chart is 112px and the
 * days under it 24px.
 */
function PictureWaits({ trade, fund, move }: { trade: PretendTrade; fund: string | null; move: Move }) {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">
        Reading the daily prices
      </p>
      <div aria-hidden className="relative">
        <div className="invisible">
          <div className="h-[136px]" />
          <PictureKeys symbol={trade.symbol} move={move} fund={fund} fundPct={move.indexPct} sold={trade.sold !== null && trade.sold.on > trade.countedFrom} />
        </div>
        <span className={`absolute inset-0 block ${SKELETON}`} />
      </div>
    </div>
  );
}

/**
 * The stop and target as the drawn bar: red from the stop to the price paid, green from there to the target, and a
 * mark at the last price the page knows. That is the sale's once sold, else the close of Lyra's latest kept check,
 * named with its day; before any result there is no mark. Under it, what the nightly check found of each level.
 */
function tradeBar(trade: PretendTrade, paid: number, money: (value: number) => string, now: Date): ComponentProps<typeof TradeBar> {
  const soldOn = trade.sold?.on ?? null;
  const priced = (level: Level | null) => (level ? { price: level.price, text: money(level.price) } : null);
  const at = (pct: number) => paid * (1 + pct / 100);
  const checked = trade.steps.find((step) => step.days === trade.latest?.days)?.dueOn ?? null;
  const mark = trade.sold
    ? trade.sold.move ? { price: at(trade.sold.move.pct), name: 'Sold' } : null
    : trade.latest && checked ? { price: at(trade.latest.pct), name: `Price on ${dayOf(checked, now)}` } : null;
  const { stop, target } = trade;
  const neither = stop && target && !stop.reachedOn && !target.reachedOn && stop.checkedTo && stop.checkedTo === target.checkedTo;
  const notes = neither
    ? [`Neither reached by ${dayOf(stop.checkedTo as string, now)}`]
    : [target ? `Target ${lowerFirst(levelWords(target, soldOn, now))}` : null, stop ? `Stop ${lowerFirst(levelWords(stop, soldOn, now))}` : null].filter((note): note is string => note !== null);
  const label = [
    `Bought at ${money(paid)}`,
    stop ? `stop ${money(stop.price)}` : null,
    target ? `target ${money(target.price)}` : null,
    mark ? (trade.sold ? (trade.sold.priceAfterSplit ? `sold at ${money(trade.sold.priceAfterSplit)} after a share split, drawn as ${money(mark.price)}` : `sold at ${money(mark.price)}`) : `${money(mark.price)} on ${dayOf(checked as string, now)}`) : null,
  ].filter(Boolean).join(', ');
  return { paid, stop: priced(stop), target: priced(target), mark, notes, label };
}
const lowerFirst = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

/**
 * The share against the fund, with the sale marked on the share's line. Nothing draws without the daily closes.
 * The key gives the answer's own figures (`move`: the kept result, or the sale's), never the end of the line:
 * after a sale the line runs on past the reader's own result. Line and result are both from the price paid.
 */
function Picture({ trade, lines, fund, move, now }: { trade: PretendTrade; lines: DrawnLines; fund: string | null; move: Move; now: Date }) {
  const soldAt = trade.sold ? lines.days.indexOf(trade.sold.on) : -1;
  const pins: ChartPin[] = soldAt > 0 && trade.sold ? [{ at: soldAt, kind: 'sell', title: `Sold ${dayOf(trade.sold.on, now, true)}` }] : [];
  // The fund is drawn only when its result is known: a line and a shaded gap with no figure would take a side the page cannot.
  const fundPct = lines.fund && fund ? move.indexPct : null;
  const first = dayOf(lines.days[0], now);
  const end = dayOf(lines.lastDay, now);
  const label = [
    `${trade.symbol} from ${first} to ${end}: ${moveWords(move.pct).text}${trade.sold ? ' when you sold' : ''}`,
    fund && fundPct !== null ? `${fund} ${moveWords(fundPct).text}` : null,
    pins.length ? pins[0].title : null,
  ]
    .filter(Boolean)
    .join(', ');
  return (
    <div>
      <AgainstIndexChart own={lines.share} index={fundPct !== null ? lines.fund : null} days={[first, end]} label={label} pins={pins} />
      <PictureKeys symbol={trade.symbol} move={move} fund={fund} fundPct={fundPct} sold={pins.length > 0} />
    </div>
  );
}

/** Where the price paid, the sale and the nightly checks are from, drawn or not. Said as the practice account says it (mark-price.ts). */
const PRICES_FROM = 'Prices: Yahoo Finance';

function Result({ read, prices, now }: { read: Ready; prices: PricesState; now: Date }) {
  const { trade } = read;
  const pay = didItPay(trade, read.shares);
  const money = (value: number) => moneyNamed(value, trade.currency ?? tradeCurrency(trade.symbol));
  const whole = (value: number) => wholeMoneyNamed(value, trade.currency ?? tradeCurrency(trade.symbol));
  const fundName = trade.indexSymbol ? indexNames([trade]).replace(/^the /, '') : null;
  const fund = fundName ? `${fundName[0].toUpperCase()}${fundName.slice(1)}` : null;
  // The picture ends where the answer does: at Lyra's latest check. After a sale it runs on, to show what came after.
  const latestDay = trade.steps.filter((step) => step.state === 'in').pop()?.dueOn ?? null;
  const lines = prices.state === 'ready' && pay.state === 'result' && pay.move ? drawnLines(prices, trade.sold ? null : latestDay) : null;
  // The last close a figure here is from. A sale is not a close: with no later check, its own day stands in its row below.
  const checkedOn = trade.sold && pay.after === null ? null : latestDay;
  const tags = trade.lyraReasons?.tags ?? null;
  const from = read.cameFrom ? CAME_FROM[read.cameFrom] : null;

  return (
    <>
      <section aria-label="Did it pay?" className="terminal-panel space-y-[12px] rounded-panel p-4">
        {pay.state === 'result' && pay.move ? (
          <HeadlineFigure
            value={pay.answer === 'yes' ? 'Yes.' : pay.answer === 'no' ? 'No.' : 'Level.'}
            sub={pay.put !== null && pay.became !== null ? `${whole(pay.put)} became ${whole(pay.became)}` : undefined}
            change={`${moveWords(pay.move.pct).text} ${pay.over}`}
            tone={moveWords(pay.move.pct).tone}
            note={
              pay.move.indexPct === null
                ? 'No index price, so ahead or behind is not known'
                : pay.inFund !== null
                  ? `In ${indexNames([trade])}: ${whole(pay.inFund)}`
                  : `${fund ?? 'The index'} ${moveWords(pay.move.indexPct).text} over the same days`
            }
          />
        ) : pay.state === 'sold_no_price' && trade.sold ? (
          <HeadlineFigure value="Not known" sub={`Sold ${dayOf(trade.sold.on, now, true)}`} note={trade.sold.splitsUnread ? "Lyra could not read this share's splits, so it cannot say what it paid" : 'The price of the sale is missing, so Lyra cannot say what it paid'} />
        ) : (
          <>
            <HeadlineFigure {...firstResult(trade, now)} />
            {/* How far through its 60 trading days, with a tick at day 5 and day 20, as drawn. */}
            {trade.daysIn !== null && trade.daysIn > 0 && trade.daysIn <= 60 ? (
              <div className="mt-[12px]">
                <ProgressTrack share={trade.daysIn / 60} ticks={[5 / 60, 20 / 60]} label={`Day ${trade.daysIn} of 60`} />
              </div>
            ) : null}
          </>
        )}
        {lines && pay.move ? (
          <>
            <Picture trade={trade} lines={lines} fund={fund} move={pay.move} now={now} />
            {!lines.fund && pay.move.indexPct !== null ? (
              <p className="text-sub text-ink-3">
                {prices.state === 'ready' && prices.index.state === 'no_price' && prices.index.why === 'no_match'
                  ? "The fund's daily prices no longer match its price when you bought, so only the share is drawn."
                  : "The fund's daily prices could not be read, so only the share is drawn."}
              </p>
            ) : null}
          </>
        ) : pay.state === 'result' && pay.move && prices.state === 'loading' ? (
          <PictureWaits trade={trade} fund={fund} move={pay.move} />
        ) : pay.state === 'result' ? (
          <p className="text-sub text-ink-3">
            {prices.state === 'ready' && prices.share.state === 'no_price' && prices.share.why === 'no_match'
              ? 'Its daily prices no longer match the price you paid, as after a share split, so no line is drawn.'
              : 'The daily prices could not be read, so no line is drawn.'}
          </p>
        ) : null}
        {pay.after !== null ? <p className="text-sub text-ink-2">After you sold, the share went on to {moveWords(pay.after).text} by Lyra&apos;s latest check.</p> : null}
        {pay.state === 'result' ? <p className="text-xs text-ink-3">{ONE_TRADE}</p> : null}
        {pay.state === 'result' && pay.move?.indexPct === null ? null : pay.state === 'result' ? (
          <Points points={pay.points} now={now} />
        ) : pay.state === 'sold_no_price' ? (
          // The checks kept before the sale are still theirs; nothing is called due on a trade that was sold.
          pay.points.length ? <Points points={pay.points} now={now} /> : null
        ) : (
          <div>
            <p className={kitLabelClass}>When Lyra checks it</p>
            <ul aria-label="When Lyra checks it" className="mt-[4px] flex gap-[12px]">
              {trade.steps.map((step) => (
                <li key={step.days} className="min-w-0 flex-1">
                  <span className="block text-sub text-ink-2">{stepWords(step, now).replace(/^Due /, '')}</span>
                  <span className="block text-xs text-ink-3">Day {step.days}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <ListCard title="The idea you tried">
        <li className="space-y-[8px] pb-[12px]">
          {tags && tags.length ? (
            <p className="flex flex-wrap gap-[6px]">
              {tags.map((tag) => (
                <Tag key={tag}>{tag}</Tag>
              ))}
            </p>
          ) : (
            <p className="text-body font-semibold text-ink">{tags ? 'No tags were shown' : 'No reason kept'}</p>
          )}
          <p className="text-xs text-ink-3">
            {tags?.length && trade.lyraReasons
              ? `Lyra's scan showed, ${dayOf(trade.lyraReasons.day, now, true)}${from ? ` · Tried from ${from}` : ''}`
              : from
                ? `Tried from ${from}`
                : 'Lyra does not know where it was tried from'}
          </p>
          {trade.reason ? <p className="break-words text-sub text-ink-2">Your reason: {trade.reason}</p> : null}
          {/* The shares and their price first, the day under them, as drawn: side by side the day broke over four lines at 320. */}
          <p data-bought>
            <b className="block break-words tabular-nums text-ink">
              {trade.boughtPrice === null ? 'No price' : read.shares !== null ? `${read.shares} ${read.shares === 1 ? 'share' : 'shares'} at ${money(trade.boughtPrice)}` : money(trade.boughtPrice)}
            </b>
            <span className="block text-ink-3">{`Bought ${dayOf(trade.boughtOn, now, true)}`}</span>
          </p>
          {trade.countedFrom !== trade.boughtOn ? <KeyValueLine label="Price from" value={dayOf(trade.countedFrom, now, true)} /> : null}
          {trade.sold ? <KeyValueLine label="Sold" value={dayOf(trade.sold.on, now, true)} /> : null}
          {trade.boughtPrice !== null && (trade.stop || trade.target) ? (
            <div className="py-[10px]">
              <TradeBar {...tradeBar(trade, trade.boughtPrice, money, now)} />
            </div>
          ) : (
            <>
              {/* With no price paid there is no bar to place them on, so they stay as words. */}
              {trade.target ? <KeyValueLine label={`Target ${money(trade.target.price)}`} value={levelWords(trade.target, trade.sold?.on ?? null, now)} /> : null}
              {trade.stop ? <KeyValueLine label={`Stop ${money(trade.stop.price)}`} value={levelWords(trade.stop, trade.sold?.on ?? null, now)} /> : null}
            </>
          )}
        </li>
      </ListCard>

      <Action block quiet href="/radar">
        Find an idea to try
      </Action>
      <SourceLine
        words={
          lines
            ? `Prices: ${lines.source}, ${lines.finished ? 'close of' : 'before the close on'} ${dayOf(lines.lastDay, now, true)} · Before dividends and fees`
            : pay.state === 'result'
              ? `${PRICES_FROM}${checkedOn ? `, close of ${dayOf(checkedOn, now, true)}` : ''} · Before dividends and fees`
              : `${PRICES_FROM} · Pretend money: nothing was bought`
        }
      />
    </>
  );
}

/**
 * Before any result the page leads with the day the first one is read, as drawn: never "no result yet". Once that
 * day has passed with nothing saved it is "due since" that day, and a read that never came says so.
 */
function firstResult(trade: PretendTrade, now: Date): { label: string; value: string; note: string } {
  const [first] = trade.steps;
  const last = trade.steps[trade.steps.length - 1].days;
  const note = trade.daysIn !== null && trade.daysIn > 0 && trade.daysIn <= last ? `Day ${trade.daysIn} of ${last}` : `Bought ${dayOf(trade.boughtOn, now, true)}`;
  if (first.state === 'not_read') return { label: `${first.days}-day result`, value: 'Not read yet', note };
  if (!first.dueOn) return { label: 'First result', value: `After ${first.days} trading days`, note };
  return { label: first.late ? 'First result due since' : 'First result', value: dayOf(first.dueOn, now, true), note };
}

export function DidItPayView({ read, prices, onRetry, now = new Date() }: { read: DidItPayState; prices: PricesState; onRetry: () => void; now?: Date }) {
  const symbol = read.state === 'ready' ? read.trade.symbol : null;
  return (
    <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
      <PageHeader title="Did it pay?" sub={symbol ? `${symbol} · pretend money` : 'Pretend money'} backHref={read.state === 'signed_out' ? TRACK_RECORD : BACK} />
      {read.state === 'loading' ? (
        <section aria-busy="true" aria-label="Did it pay?" className="terminal-panel space-y-[12px] rounded-panel p-4">
          <p role="status" className="sr-only">
            Reading your pretend trade
          </p>
          <span aria-hidden className={`block h-[40px] w-[96px] ${SKELETON}`} />
          <span aria-hidden className={`block h-[20px] w-[220px] max-w-full ${SKELETON}`} />
          <span aria-hidden className={`block h-[168px] w-full ${SKELETON}`} />
        </section>
      ) : read.state === 'ready' ? (
        <Result read={read} prices={prices} now={now} />
      ) : read.state === 'failed' ? (
        <EmptyState
          line="This trade could not be read."
          second="Nothing is lost."
          action={<Action onClick={onRetry}>Try again</Action>}
          link={{ label: 'Back to your pretend trades', href: BACK }}
        />
      ) : read.state === 'signed_out' ? (
        // A site with no accounts keeps no pretend trades, so it offers no sign-in that leads nowhere.
        <EmptyState
          line="A pretend trade is kept on an account."
          second={isSupabaseConfigured() ? 'Sign in to see yours.' : undefined}
          action={isSupabaseConfigured() ? <Action href="/auth/login">Sign in</Action> : undefined}
          link={{ label: 'Back to Track Record', href: TRACK_RECORD }}
        />
      ) : (
        <EmptyState line="Lyra has no pretend trade of yours here." link={{ label: 'Back to your pretend trades', href: BACK }} />
      )}
    </div>
  );
}

/** The page: reads its one trade and draws it. */
export function DidItPay({ id }: { id: string }) {
  const { read, retry } = useDidItPay(id);
  const prices = useTradePrices(id, read.state === 'ready' && didItPay(read.trade, read.shares).state === 'result');
  return <DidItPayView read={read} prices={prices} onRetry={retry} />;
}
