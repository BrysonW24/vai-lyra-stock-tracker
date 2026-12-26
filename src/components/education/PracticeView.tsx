'use client';

import { useEffect, useState } from 'react';
import { Book, Compass, FlaskConical, Plus, RotateCw } from 'lucide-react';
import { Action, EmptyState, ICON, ListCard, Notice, PlainRow, SourceLine, TickerRow } from '@/components/ScreenKit';
import { StatTiles, type StatTile } from '@/components/ScreenKitCards';
import { AgainstIndexChart } from '@/components/ScreenKitCharts';
import { Chips, LessonAnswers, PageHeader, fieldLabelClass } from '@/components/ScreenKitForms';
import { LocalTime } from '@/components/LocalTime';
import { SKELETON } from '@/components/phone/Figure';
import { tradeDay, tradePrice, useTradeLogs, type HoldingTrade } from '@/components/trades/useTradeLogs';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import { dateWords } from '@/lib/date-words';
import { formatNumber, formatSharePrice, formatSignedPercent, formatWholeMoney } from '@/lib/format';
import type { PastSetup, Pattern, PatternChart, PracticeRead } from '@/lib/practice';
import { listingOf } from '@/lib/price-as-of';
import { tradeCurrency } from '@/lib/symbols';
import { FEELING_ANSWERS, PLAN_ANSWERS, loadReflections, saveReflection, type FeelingAnswer, type PlanAnswer } from '@/lib/trade-reflections';

type View = 'pattern' | 'setup' | 'reflect';
const VIEWS: readonly View[] = ['pattern', 'setup', 'reflect'];
const TITLES: Record<View, string> = { pattern: 'Spot the pattern', setup: 'What would you do?', reflect: 'Reflect' };

function viewIn(state: unknown): View | null {
  const asked = (state as { practiceView?: unknown } | null)?.practiceView;
  return VIEWS.includes(asked as View) ? (asked as View) : null;
}
const toTop = () => {
  if (typeof document !== 'undefined') document.documentElement.scrollTo?.({ top: 0, behavior: 'instant' });
};

/** The day of a close, on the clock of the exchange it came from: the same on the server and in every browser. */
function day(iso: string, symbol: string, year = false): string {
  const at = dateWords(new Date(iso), listingOf(symbol).zone);
  return at ? `${at.day} ${at.month}${year ? ` ${at.year}` : ''}` : '';
}
function month(setup: PastSetup): string {
  const at = dateWords(new Date(setup.signalTime), listingOf(setup.symbol).zone);
  return at ? `${at.month} ${at.year}` : '';
}
/** The fixed, blind order cases are shown in: by signal date, oldest first, whatever happened next. */
const inDateOrder = (setups: PastSetup[]) => [...setups].sort((a, b) => a.signalTime.localeCompare(b.signalTime));

const CARD = 'terminal-panel rounded-panel';
const CARD_TITLE = 'px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink';

/** What the page says when there is no past chart to show. */
function NoCharts({ read }: { read: Exclude<PracticeRead, { state: 'unread' }> }) {
  const [line, second] =
    read.state === 'no-history'
      ? ["Past charts come from Lyra's scan history.", 'This device has none: Solo keeps no scan history.']
      : read.state === 'none'
        ? ['No past chart can be drawn yet.', 'One appears once a strong setup has a measured 20-day result.']
        : ['No pattern to spot yet.', 'The past charts on hand all show the same one.'];
  return (
    <ListCard label="Past charts">
      <PlainRow name={line} second={second} />
    </ListCard>
  );
}

const PATTERNS: ReadonlyArray<{ value: Pattern; label: string }> = [
  { value: 'turning', label: 'Fallen and starting to turn' },
  { value: 'breaking', label: 'Breaking out to new highs' },
  { value: 'falling', label: 'Still falling' },
];
/** Why the right answer is right, and what the chart shows instead when another is picked. */
const SHOWS: Record<Pattern, { right: string; instead: string }> = {
  turning: { right: 'This is the setup Lyra scores.', instead: 'It is off its low, and still under where it began.' },
  breaking: { right: 'It ends at its highest close.', instead: 'Look again: it ends at its highest close.' },
  falling: { right: 'It ends at its lowest close.', instead: 'Look again: it ends at its lowest close.' },
};

/** A name and a past stretch of its closes, with the prices up the side and the first and last day under it. */
function PastChart({ symbol, company, closes, from, to, feed }: Omit<PatternChart, 'pattern'>) {
  const first = closes[0]!;
  const currency = tradeCurrency(symbol);
  // Whole prices only where two gridlines, at least 1% apart, cannot round to the same one.
  const price = (value: number) => (first < 100 ? formatSharePrice(value, currency) : formatWholeMoney(value, currency));
  // The scale has no room for "US$1,234", so it is plain numbers, as on the stock page, and the line under it names the money.
  const mark = (value: number) => formatNumber(value, first < 100 ? 2 : 0);
  const inMoney = currency === 'USD' ? ' in US$' : currency === 'AUD' ? ' in A$' : '';
  // The chart is drawn as the change from its first close, and its scale is printed as the prices those are.
  const words = `${symbol} hourly closes, past data, ${day(from, symbol)} to ${day(to, symbol, true)}: starts at ${price(first)}, lowest ${price(Math.min(...closes))}, highest ${price(Math.max(...closes))}, ends at ${price(closes[closes.length - 1]!)}.`;
  return (
    <>
      <ul className="px-[16px]">
        <TickerRow symbol={symbol} company={company ? `${company} · past data, hourly` : 'Past data, hourly'} />
      </ul>
      <div className="px-[16px] pb-[14px] pt-[4px]">
        <AgainstIndexChart
          own={closes.map((close) => (close / first - 1) * 100)}
          days={[day(from, symbol), day(to, symbol, true)]}
          label={words}
          format={(change) => mark(first * (1 + change / 100))}
        />
        <p className="mt-[4px] text-xs text-ink-3">{`Hourly closes${inMoney}: ${feed ?? 'the feed was not kept'}`}</p>
      </div>
    </>
  );
}

/** One past chart to read. The card keeps its place when it is answered: only the reason opens, under the answer picked. */
function PatternCard({ chart, picked, onPick }: { chart: PatternChart; picked: Pattern | null; onPick: (value: Pattern) => void }) {
  return (
    <section aria-label="Spot the pattern" className={CARD}>
      <h2 className={CARD_TITLE}>Spot the pattern · 1 minute</h2>
      <PastChart {...chart} />
      <p aria-hidden className="px-[16px] pb-[8px] text-body font-semibold text-ink">
        This chart is...
      </p>
      <LessonAnswers
        label="This chart is..."
        answers={PATTERNS.map(({ value, label }) => ({ value, label, why: value === chart.pattern ? SHOWS[value].right : SHOWS[chart.pattern].instead }))}
        right={chart.pattern}
        picked={picked}
        onPick={onPick}
      />
    </section>
  );
}

const CHOICES = [
  { value: 'wait', label: 'Wait and watch' },
  { value: 'small', label: 'Plan a small entry' },
  { value: 'skip', label: 'Skip it' },
];

const moveTile = (label: string, value: number): StatTile => ({ label, figure: formatSignedPercent(value), tone: value > 0 ? 'up' : value < 0 ? 'down' : undefined });

/** The 20 trading days after the signal, as Lyra measured them. */
function WhatHappened({ setup }: { setup: PastSetup }) {
  const { symbol, after, returns } = setup;
  const tiles = [moveTile('20 days later', returns.d20)];
  if (returns.d1 !== null) tiles.push(moveTile('1 day later', returns.d1));
  else if (returns.d5 !== null) tiles.push(moveTile('5 days later', returns.d5));
  return (
    <section aria-label="What happened" className={CARD}>
      <h2 className={CARD_TITLE}>What happened</h2>
      <div className="grid gap-[12px] px-[16px] pb-[12px] pt-[8px]">
        {after ? (
          <div>
            <AgainstIndexChart
              own={after.points}
              index={after.points.map(() => 0)}
              days={[day(setup.signalTime, symbol), day(after.to, symbol, true)]}
              label={`${symbol} from ${day(setup.signalTime, symbol)} to ${day(after.to, symbol, true)}: ended ${formatSignedPercent(returns.d20)}, lowest ${formatSignedPercent(Math.min(...after.points))}, highest ${formatSignedPercent(Math.max(...after.points))}.`}
            />
          </div>
        ) : null}
        <StatTiles tiles={tiles} />
        {/* With no line there is no end day to name, so the day it is counted from is. */}
        <p className="text-xs text-ink-3">{`${after ? '20 trading days' : `Counted in trading days from ${day(setup.signalTime, symbol, true)}`}${setup.feed ? `, on ${setup.feed} prices` : ', and the price feed was not kept'}`}</p>
      </div>
      <ul className="border-t border-line px-[16px]">
        <PlainRow tall name="There is no right answer here." second="This is one past case, not a forecast." />
      </ul>
    </section>
  );
}

function WhatWouldYouDo({ setup, onNext }: { setup: PastSetup; onNext: (() => void) | null }) {
  const [choice, setChoice] = useState<string>('');
  return (
    <>
      {/* The chart stops on the day of the choice: what came after is drawn only once one is made. */}
      <section aria-label="The setup" className={`${CARD} pt-[8px]`}>
        <PastChart symbol={setup.symbol} company={setup.company} feed={setup.feed} {...setup.before} />
        <div className="grid gap-[12px] px-[16px] pb-[16px]">
          <p className="text-body font-semibold text-ink">
            {setup.symbol} scored {setup.score} on {day(setup.signalTime, setup.symbol)}.
          </p>
          <ScoreLabel />
          <Chips label="What would you do?" value={choice} onChange={setChoice} options={CHOICES} />
        </div>
      </section>
      {choice ? (
        <>
          <WhatHappened setup={setup} />
          {onNext ? (
            <Action block onClick={onNext}>
              Next setup
            </Action>
          ) : null}
          <Action quiet wide href="/track-record">
            See the Track Record
          </Action>
        </>
      ) : null}
    </>
  );
}

const PLAN_WORDS: Record<PlanAnswer, string> = { followed: 'Yes, and I followed it', changed: 'Yes, but I changed it', none: 'No plan' };
const FEELING_WORDS: Record<FeelingAnswer, string> = { calm: 'Calm', rushed: 'Rushed', worried: 'Worried' };

function Reflect({ trade }: { trade: HoldingTrade }) {
  const kept = loadReflections()[trade.id];
  const [plan, setPlan] = useState<PlanAnswer | ''>(kept?.plan ?? '');
  const [feeling, setFeeling] = useState<FeelingAnswer | ''>(kept?.feeling ?? '');
  const [saved, setSaved] = useState<'idle' | 'saved' | 'failed'>('idle');
  return (
    <div className="space-y-3">
      <section aria-label="Your trade" className={`${CARD} space-y-3 px-[16px] pb-[16px]`}>
        <ul className="border-b border-line">
          <TickerRow symbol={trade.symbol} company={`You logged a ${trade.side === 'sell' ? 'sell' : 'buy'}`} value={tradePrice(trade)} sub={tradeDay(trade)} />
        </ul>
        <div className="space-y-2">
          <p className={fieldLabelClass}>Did you have a plan?</p>
          <Chips label="Did you have a plan?" value={plan} onChange={(v) => setPlan(v as PlanAnswer)} options={PLAN_ANSWERS.map((value) => ({ value, label: PLAN_WORDS[value] }))} />
        </div>
        <div className="space-y-2">
          <p className={fieldLabelClass}>How did you feel?</p>
          <Chips label="How did you feel?" value={feeling} onChange={(v) => setFeeling(v as FeelingAnswer)} options={FEELING_ANSWERS.map((value) => ({ value, label: FEELING_WORDS[value] }))} />
        </div>
      </section>
      <Action block disabled={!plan || !feeling} onClick={() => plan && feeling && setSaved(saveReflection(trade.id, plan, feeling) ? 'saved' : 'failed')}>
        Save
      </Action>
      {saved === 'saved' ? <Notice kind="good" headline="Saved on this device." /> : null}
      {saved === 'failed' ? <Notice kind="trouble" headline="This browser would not save it." /> : null}
      {/* The drawing says "kept with the trade"; the answers are kept in this browser, so the line says that. */}
      <p className="text-xs text-ink-3">Only you see this; it is kept on this device only.</p>
    </div>
  );
}

/** Reflect before anything is logged, or when the trades could not be read. */
function NothingToReflectOn({ unread }: { unread: boolean }) {
  return (
    <section aria-label="Reflect" className={CARD}>
      {unread ? (
        <EmptyState icon={Book} group="learn" line="Your trades could not be read just now." second="Try again in a while." />
      ) : (
        <EmptyState
          icon={Book}
          group="learn"
          line="No trade logged yet"
          second="Reflect opens after your first one."
          action={
            <Action quiet href="/trades">
              <Plus aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
              Log a trade
            </Action>
          }
        />
      )}
    </section>
  );
}

/** Practice while its past charts are being read: the same head, and outlines the height of what is coming. */
export function PracticePending() {
  return (
    <div className="space-y-3" aria-busy="true">
      <PageHeader title="Practice" sub="Real past charts" backHref="/education" />
      <p role="status" className="sr-only">
        Loading past charts
      </p>
      {[['h-[20px]', 'h-[52px]', 'h-[136px]', 'h-[52px]', 'h-[52px]', 'h-[52px]'], ['h-[52px]', 'h-[52px]', 'h-[52px]']].map((bars, card) => (
        <div key={card} aria-hidden className={`${CARD} grid gap-[8px] p-[16px]`}>
          {bars.map((height, bar) => (
            <span key={bar} data-skeleton className={`block ${height} ${SKELETON}`} />
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Practice (learn-practice-v3.html): it opens on a real past chart to read, and answers in place. What would you
 * do? shows past setups from Lyra's own scan history in date order, the Paper Bot is linked, and Reflect asks
 * about the reader's latest logged trade. Each opens at the same address as a history entry.
 */
export function PracticeView({ read, solo, triedAt }: { read: PracticeRead; solo: boolean; /** When the past charts were asked for, for a read that failed. */ triedAt?: string }) {
  const [view, setView] = useState<View | null>(null);
  const [chartAt, setChartAt] = useState(0);
  const [picked, setPicked] = useState<Pattern | null>(null);
  const [setupAt, setSetupAt] = useState(0);
  const trades = useTradeLogs(solo, true);
  const latest = trades.state === 'ready' ? trades.logs.filter((t) => t.status === 'applied').sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null : null;

  useEffect(() => {
    const state = window.history.state as Record<string, unknown> | null;
    if (viewIn(state)) {
      const { practiceView: _stale, ...rest } = state ?? {};
      window.history.replaceState(rest, '', window.location.href);
    }
    // Back or forward shows a chart that has not been answered: an answer belongs to the visit it was given in.
    const show = (next: View | null) => {
      setView(next);
      setPicked(null);
    };
    const onPop = (event: PopStateEvent) => {
      show(viewIn(event.state));
      toTop();
    };
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) show(viewIn(window.history.state));
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pageshow', onShow);
    };
  }, []);
  const enter = (next: View) => {
    setView(next);
    const state = window.history.state as Record<string, unknown> | null;
    window.history.pushState({ ...(state ?? {}), practiceView: next }, '', window.location.href);
  };
  const open = (next: View) => {
    // From one part to another (Reflect to What would you do?) Back still leads to Practice, not through both.
    if (view) {
      setView(next);
      window.history.replaceState({ ...((window.history.state as Record<string, unknown> | null) ?? {}), practiceView: next }, '', window.location.href);
    } else enter(next);
    toTop();
  };
  const back = () => {
    if (viewIn(window.history.state)) window.history.back();
    else {
      setView(null);
      setPicked(null);
      toTop();
    }
  };

  const charts = read.state === 'ready' ? read.charts : [];
  const chart = charts[chartAt % (charts.length || 1)];
  const setups = read.state === 'ready' ? inDateOrder(read.setups) : [];
  const setup = setups[setupAt % (setups.length || 1)];
  const setupRow = setup ? <PlainRow name="What would you do?" second="A past setup, then what happened" icon={Compass} group="learn" onClick={() => open('setup')} chevron /> : null;
  const paperRow = <PlainRow name="Try it with pretend money" second="Opens the Paper Bot" icon={FlaskConical} group="research" href="/paper-bot" chevron />;
  // The chart card is in one place in the tree for both views, so answering it moves nothing and keeps the focus.
  const reading = view === null || view === 'pattern';
  return (
    <div className="space-y-3">
      {view ? <PageHeader title={TITLES[view]} sub={view === 'setup' && setup ? `A past setup · ${month(setup)}` : 'Practice'} onBack={back} /> : <PageHeader title="Practice" sub="Real past charts" backHref="/education" />}
      {reading && chart ? (
        <PatternCard
          key={chart.symbol}
          chart={chart}
          picked={picked}
          onPick={(value) => {
            setPicked(value);
            if (!view) enter('pattern');
          }}
        />
      ) : null}
      {view === 'pattern' && picked && charts.length > 1 ? (
        <Action
          block
          onClick={() => {
            setChartAt((n) => n + 1);
            setPicked(null);
            toTop();
          }}
        >
          Next chart
        </Action>
      ) : null}
      {view === 'setup' && setup ? (
        <WhatWouldYouDo
          key={`${setup.symbol}-${setup.signalTime}`}
          setup={setup}
          onNext={
            setups.length > 1
              ? () => {
                  setSetupAt((n) => n + 1);
                  toTop();
                }
              : null
          }
        />
      ) : null}
      {view === 'reflect' && trades.state !== 'loading' ? (
        latest ? (
          <Reflect key={latest.id} trade={latest} />
        ) : (
          <>
            <NothingToReflectOn unread={trades.state === 'unavailable'} />
            <ListCard label="More practice">
              {setupRow}
              {paperRow}
            </ListCard>
          </>
        )
      ) : null}
      {view === null && read.state === 'unread' ? (
        <>
          <Notice kind="trouble" headline="Past charts could not be read just now." lines={['Nothing here has changed.', 'Try again in a minute.']} facts={triedAt ? [<span key="tried">Tried <LocalTime iso={triedAt} /></span>] : undefined} />
          <ListCard label="More practice">{paperRow}</ListCard>
          <form action="/education/practice" method="get">
            <Action quiet wide type="submit">
              <RotateCw aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
              Try again
            </Action>
          </form>
        </>
      ) : null}
      {view === null && read.state !== 'unread' ? (
        <>
          {chart ? null : <NoCharts read={read} />}
          <ListCard label="More practice">
            {setupRow}
            {paperRow}
            {latest ? (
              <PlainRow name="Reflect on a trade" second={`Your ${latest.symbol} trade, ${tradeDay(latest)}`} icon={Book} group="learn" onClick={() => open('reflect')} chevron />
            ) : trades.state === 'ready' ? (
              <PlainRow name="Reflect on a trade" second="After you log one" icon={Book} group="learn" onClick={() => open('reflect')} chevron />
            ) : (
              // "After you log one" is only true once the trades were read and there are none. A read that
              // failed says so; one still under way says nothing yet.
              <PlainRow name="Reflect on a trade" second={trades.state === 'unavailable' ? 'Your trades could not be read just now' : undefined} icon={Book} group="learn" />
            )}
          </ListCard>
          <SourceLine words="Past data only; practice is not advice." />
        </>
      ) : null}
    </div>
  );
}
