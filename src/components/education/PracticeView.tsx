'use client';

import { useEffect, useState } from 'react';
import { Book, Compass, FlaskConical } from 'lucide-react';
import { Action, ListCard, Notice, PlainRow, SourceLine } from '@/components/ScreenKit';
import { LessonCard, LineChart } from '@/components/ScreenKitCards';
import { Chips, PageHeader, fieldLabelClass } from '@/components/ScreenKitForms';
import { STRONG_SCORE } from '@/lib/score-bands';
import { tradeDay, tradeWords, useTradeLogs, type HoldingTrade } from '@/components/trades/useTradeLogs';
import { formatSignedPercent } from '@/lib/format';
import type { PastSetup, PracticeRead } from '@/lib/practice';
import { FEELING_ANSWERS, PLAN_ANSWERS, loadReflections, saveReflection, type FeelingAnswer, type PlanAnswer } from '@/lib/trade-reflections';

type View = 'pattern' | 'setup' | 'reflect';
const VIEWS: readonly View[] = ['pattern', 'setup', 'reflect'];
const TITLES: Record<View, string> = { pattern: 'Study a past setup', setup: 'What would you do?', reflect: 'Reflect' };

function viewIn(state: unknown): View | null {
  const asked = (state as { practiceView?: unknown } | null)?.practiceView;
  return VIEWS.includes(asked as View) ? (asked as View) : null;
}
const toTop = () => {
  if (typeof document !== 'undefined') document.documentElement.scrollTo?.({ top: 0, behavior: 'instant' });
};

const day = (iso: string) => new Date(iso).toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
const dates = (setup: PastSetup) => `${day(setup.from)} to ${day(setup.to)}`;
/** The fixed, blind order cases are shown in: by signal date, oldest first, whatever happened next. */
const inDateOrder = (setups: PastSetup[]) => [...setups].sort((a, b) => a.signalTime.localeCompare(b.signalTime));
const name = (setup: PastSetup) => (setup.company ? `${setup.symbol} · ${setup.company}` : setup.symbol);

/** A past chart: the stored closes before the engine's reading, labelled as past data with its dates. */
function PastChart({ setup }: { setup: PastSetup }) {
  return (
    <figure>
      <LineChart values={setup.closes} label={`${setup.symbol} hourly closes from ${dates(setup)}, past data`} />
      <figcaption className="mt-[4px] text-xs text-ink-3">Hourly closes · past data · {dates(setup)}</figcaption>
    </figure>
  );
}

/** What the page says when there is no past setup to show. */
function NoSetups({ read }: { read: Exclude<PracticeRead, { state: 'ready' }> }) {
  const [line, second] =
    read.state === 'no-history'
      ? ['Past setups come from Lyra\'s scan history.', 'This device has none: Solo keeps no scan history.']
      : read.state === 'unread'
        ? ['Past setups could not be read just now.', 'Try again in a while.']
        : ['No past setup can be drawn yet.', 'One appears once a strong setup has a measured 20-day result.'];
  return (
    <ListCard label="Past setups">
      <PlainRow name={line} second={second} />
    </ListCard>
  );
}

/**
 * Study a past setup: the chart first, then the engine's own reading and why. Not a quiz: the engine's
 * readings come from its score, and only a strong setup maps truthfully onto "fallen and starting to
 * turn" (no status means "still falling" or "breaking out"), so a quiz would always have one answer.
 */
function StudyPastSetup({ setups }: { setups: PastSetup[] }) {
  const [at, setAt] = useState(0);
  const [shown, setShown] = useState(false);
  const setup = setups[at % setups.length]!;
  return (
    <div className="space-y-3">
      <LessonCard label={name(setup)} line="What is this chart doing?" picture={<PastChart setup={setup} />} />
      {shown ? (
        <>
          <ListCard title="Lyra's reading">
            <PlainRow name="Strong setup" value={`Score ${setup.score}`} tone="up" second={`At the last close shown, ${day(setup.signalTime)}`} />
          </ListCard>
          <Notice
            headline="Fallen and starting to turn: the setup Lyra scores."
            lines={[
              `A score of ${STRONG_SCORE} or more means the data closely fit what Lyra looks for.`,
              'It looks for RSI between 35 and 50 and rising, MACD bars below zero and rising, and a price near its recent low.',
              'A reading is not a promise of what comes next.',
            ]}
          />
        </>
      ) : (
        <Action block onClick={() => setShown(true)}>
          Show Lyra&apos;s reading
        </Action>
      )}
      {setups.length > 1 ? (
        <Action
          quiet
          wide
          onClick={() => {
            setAt((n) => n + 1);
            setShown(false);
            toTop();
          }}
        >
          Next setup
        </Action>
      ) : null}
    </div>
  );
}

const CHOICES = [
  { value: 'wait', label: 'Wait and watch' },
  { value: 'small', label: 'Plan a small entry' },
  { value: 'skip', label: 'Skip it' },
];

function WhatWouldYouDo({ setups }: { setups: PastSetup[] }) {
  const [at, setAt] = useState(0);
  const [choice, setChoice] = useState<string>('');
  const setup = setups[at % setups.length]!;
  const move = (value: number | null) => (value === null ? 'Not measured' : formatSignedPercent(value));
  const tone = (value: number | null) => (value === null || value === 0 ? 'flat' : value > 0 ? 'up' : 'down');
  return (
    <div className="space-y-3">
      <LessonCard label={`One past case · signal on ${day(setup.signalTime)}`} line={`${name(setup)} scored ${setup.score}.`} picture={<PastChart setup={setup} />}>
        <div className="px-[16px] pb-[16px]">
          <Chips label="What would you do?" value={choice} onChange={setChoice} options={CHOICES} />
        </div>
      </LessonCard>
      {choice ? (
        <>
          <ListCard title="What happened">
            <PlainRow name="1 day after the signal" value={move(setup.returns.d1)} tone={tone(setup.returns.d1)} />
            <PlainRow name="5 days after the signal" value={move(setup.returns.d5)} tone={tone(setup.returns.d5)} />
            <PlainRow name="20 days after the signal" value={move(setup.returns.d20)} tone={tone(setup.returns.d20)} second={`From the signal on ${day(setup.signalTime)}, as Lyra measured it on Yahoo Finance prices`} />
          </ListCard>
          <Notice headline="There is no right answer here." lines={['This is one past case, not a forecast.', 'Cases come in date order, whatever happened next.']} />
        </>
      ) : null}
      {setups.length > 1 ? (
        <Action
          block
          onClick={() => {
            setAt((n) => n + 1);
            setChoice('');
            toTop();
          }}
        >
          Next setup
        </Action>
      ) : null}
      <Action quiet wide href="/track-record">
        See the Track Record
      </Action>
    </div>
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
      <ListCard label="Your trade">
        <PlainRow name={trade.symbol} second={`${tradeWords(trade)} · ${tradeDay(trade)}`} />
      </ListCard>
      <section className="terminal-panel space-y-3 rounded-panel p-4">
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

/**
 * Practice (learn-practice.html): learning joined to the rest of Lyra. Study a past setup and What would
 * you do? show past setups from Lyra's own scan history, in date order; the Paper Bot is linked; Reflect appears once
 * the reader has logged a trade. Each opens at the same address as a history entry.
 */
export function PracticeView({ read, solo }: { read: PracticeRead; solo: boolean }) {
  const [view, setView] = useState<View | null>(null);
  const trades = useTradeLogs(solo, true);
  const latest = trades.state === 'ready' ? trades.logs.filter((t) => t.status === 'applied').sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null : null;

  useEffect(() => {
    const state = window.history.state as Record<string, unknown> | null;
    if (viewIn(state)) {
      const { practiceView: _stale, ...rest } = state ?? {};
      window.history.replaceState(rest, '', window.location.href);
    }
    const onPop = (event: PopStateEvent) => {
      setView(viewIn(event.state));
      toTop();
    };
    const onShow = (event: PageTransitionEvent) => {
      if (event.persisted) setView(viewIn(window.history.state));
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pageshow', onShow);
    };
  }, []);
  const open = (next: View) => {
    setView(next);
    const state = window.history.state as Record<string, unknown> | null;
    window.history.pushState({ ...(state ?? {}), practiceView: next }, '', window.location.href);
    toTop();
  };
  const back = () => {
    if (viewIn(window.history.state)) window.history.back();
    else {
      setView(null);
      toTop();
    }
  };

  if (view) {
    return (
      <div className="space-y-3">
        <PageHeader title={TITLES[view]} onBack={back} />
        {view === 'reflect' ? (
          latest ? (
            <Reflect trade={latest} />
          ) : (
            <ListCard label="Reflect">
              {trades.state === 'unavailable' ? (
                <PlainRow name="Your trades could not be read just now." second="Try again in a while." />
              ) : (
                <PlainRow name="Log a trade first." second="Reflect asks about your latest logged trade." />
              )}
            </ListCard>
          )
        ) : read.state !== 'ready' ? (
          <NoSetups read={read} />
        ) : view === 'pattern' ? (
          <StudyPastSetup setups={inDateOrder(read.setups)} />
        ) : (
          <WhatWouldYouDo setups={inDateOrder(read.setups)} />
        )}
      </div>
    );
  }

  const first = read.state === 'ready' ? inDateOrder(read.setups)[0] : undefined;
  return (
    <div className="space-y-3">
      <PageHeader title="Practice" backHref="/education" />
      {first ? (
        <LessonCard label="Study a past setup · 1 minute" line="What is this chart doing?" picture={<PastChart setup={first} />}>
          <div className="px-[16px] pb-[16px]">
            <Action block onClick={() => open('pattern')}>
              Have a look
            </Action>
          </div>
        </LessonCard>
      ) : (
        <NoSetups read={read as Exclude<PracticeRead, { state: 'ready' }>} />
      )}
      {/* The drawn rows: a tile each (a compass, a flask, a book), in the kit's own row. */}
      <ListCard label="More practice">
        {first ? <PlainRow name="What would you do?" second="A past setup, then what happened" icon={Compass} group="learn" onClick={() => open('setup')} chevron /> : null}
        <PlainRow name="Try it with pretend money" second="Opens the Paper Bot" icon={FlaskConical} group="research" href="/paper-bot" chevron />
        {latest ? (
          <PlainRow name="Reflect on a trade" second={`Your ${latest.symbol} trade, ${tradeDay(latest)}`} icon={Book} group="learn" onClick={() => open('reflect')} chevron />
        ) : (
          // "After you log one" is only true once the trades were read and there are none. A read that
          // failed says so; one still under way says nothing yet.
          <PlainRow name="Reflect on a trade" second={trades.state === 'ready' ? 'After you log one' : trades.state === 'unavailable' ? 'Your trades could not be read just now' : undefined} icon={Book} group="learn" />
        )}
      </ListCard>
      <SourceLine words="Past data only; practice is not advice." />
    </div>
  );
}
