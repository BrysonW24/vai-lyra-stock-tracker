'use client';

import { useEffect, useRef, useState } from 'react';
import { GraduationCap } from 'lucide-react';
import { Action, ListCard, Notice, PlainRow } from '@/components/ScreenKit';
import { LessonCard } from '@/components/ScreenKitCards';
import { BackRow, Chips, OpeningRow } from '@/components/ScreenKitForms';
import { EducationCarousel, WALKTHROUGH_CARDS } from '@/components/education/EducationCarousel';
import { useLearnProgress } from '@/components/education/LearnProgressViews';
import { LessonFigure } from '@/components/education/LessonFigure';
import { LEARN_PROGRESS_CHANGED, doneInTrack, learnProgressUnread, lessonKey } from '@/lib/learn-progress';
import { getTrack, lessonHref, lessonPicture } from '@/lib/lessons';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';

type Level = 'beginner' | 'intermediate' | 'advanced';

interface Topic {
  t: string;
  summary: string;
  def: string;
  why: string;
  console: string;
  example: string;
}

/** The beginner path's six steps are the six lessons of Lyra itself: their titles come from the lessons, one source. */
const BEGINNER = getTrack('lyra-itself')!;
const BEGINNER_LESSONS = BEGINNER.lessons;

const PATH: Record<Level, { blurb: string; topics: Topic[] }> = {
  beginner: {
    blurb: 'The few ideas that make everything else click. No jargon.',
    topics: [
      {
        t: BEGINNER_LESSONS[0]!.title,
        summary: 'Owning a tiny slice of a real business.',
        def: 'A share is a unit of ownership in a company - own one and you own a fraction of its assets and future profits.',
        why: 'Over time a share tends to follow how the business does, so you are backing a real company, not just a number on a screen.',
        console: 'Lyra tracks momentum on real listed companies; every ticker is a business you can read up on before you act.',
        example: 'Buying NVDA means owning a sliver of Nvidia - your slice rises and falls with the business and its momentum.',
      },
      {
        t: BEGINNER_LESSONS[1]!.title,
        summary: 'Price is now; momentum is the change.',
        def: 'Price is what a share costs right now. Momentum is the rate and direction of change - speeding up or slowing down.',
        why: 'A cheap-looking price can keep falling and a high one can keep rising. Momentum tells you which way the energy is flowing.',
        console: 'Lyra is a momentum engine - it scores the change, not just the level, so you catch turns early instead of guessing tops and bottoms.',
        example: 'A stock down 20% but turning up is very different from one still falling - the score captures that difference.',
      },
      {
        t: BEGINNER_LESSONS[2]!.title,
        summary: 'A 0-100 gauge of buying vs selling pressure.',
        def: 'Relative Strength Index compares recent gains to recent losses over 14 periods, scaled 0-100.',
        why: 'It shows whether a stock has been bought hard (high, can run hot) or sold hard (low, can be due a bounce) - and which way it is turning.',
        console: 'Lyra reads RSI low-and-rising as part of a recovery setup; the value and an up/down arrow show on every signal row and in the drawer.',
        example: 'RSI 43 with an up arrow = sold off but recovering. RSI 78 = run hot, risky to chase.',
      },
      {
        t: BEGINNER_LESSONS[3]!.title,
        summary: 'Is selling pressure starting to ease?',
        def: 'MACD compares a faster and a slower average of price; the histogram shows the gap between them.',
        why: 'When the histogram shrinks toward zero and turns up, downward pressure is fading - often an early sign of a turn.',
        console: 'Lyra treats a recovering MACD histogram as confirmation that a setup is real, not just a one-bar blip.',
        example: 'A histogram at -1.9 but rising is improving; flat or falling is not yet confirming.',
      },
      {
        t: BEGINNER_LESSONS[4]!.title,
        summary: 'Decide your exit before you ever enter.',
        def: 'Risk management means sizing positions and setting an exit so a single trade can never hurt you badly.',
        why: 'You will be wrong often; survival comes from small planned losses and letting winners run - not from being right every time.',
        console: 'Lyra never tells you to buy or sell - it surfaces setups and risks so you make a planned decision. Research, not advice.',
        example: 'Risking a fixed small amount per trade means ten wrong calls in a row still leaves you in the game.',
      },
      {
        t: BEGINNER_LESSONS[5]!.title,
        summary: 'It flags names to review - it never tells you to buy or sell.',
        def: 'Lyra scans the market for momentum patterns (RSI recovering, MACD easing, volume confirming) and scores each setup, surfacing the names worth a closer look.',
        why: 'It does the watching so you do not have to stare at charts all day - but the decision, and the risk, always stay yours.',
        console: 'Every signal row, score and explainer is research, not advice. Lyra never places trades or tells you to buy or sell.',
        example: 'A name appears with a rising score and RSI turning up = "worth reviewing", not "buy now". You decide.',
      },
    ],
  },
  intermediate: {
    blurb: 'Read a chart yourself - structure, levels and confirmation.',
    topics: [
      {
        t: 'Candlesticks',
        summary: 'What each bar says about the buyer/seller fight.',
        def: 'A candle shows the open, high, low and close for a period; the body is open-to-close, the wicks are the extremes.',
        why: 'The shape (long wicks, small body) reveals who won the period - useful for spotting reversals and continuation.',
        console: "Lyra's live charts are candles; reading them adds nuance on top of the deterministic score.",
        example: 'A long lower wick after a sell-off shows buyers stepped in - a potential bottoming tail.',
      },
      {
        t: 'Support & resistance',
        summary: 'The levels where price tends to react.',
        def: 'Support is a price area where buyers have repeatedly stepped in; resistance is where sellers have.',
        why: 'These levels frame risk - they tell you where a move is likely to pause, bounce, or break.',
        console: 'Use them to judge how far a Lyra setup has to run before it hits a wall, and where a sensible exit sits.',
        example: 'A setup approaching prior resistance with strong momentum may break out - or stall. The level tells you which to watch.',
      },
      {
        t: 'Moving averages',
        summary: 'Trend context from the 20 / 50 / 200.',
        def: 'A moving average is the average price over N periods, smoothing noise into a trend line.',
        why: 'Price above a rising 200-day is a long-term uptrend; below a falling one is a downtrend. The 20/50 show shorter swings.',
        console: "Lyra's price-location score factors where price sits vs these averages - a recovery above the 200 beats one below it.",
        example: 'A momentum setup reclaiming the 50-day average is higher quality than one still beneath it.',
      },
      {
        t: 'Volume confirmation',
        summary: 'Does participation actually back the move?',
        def: 'Volume is how many shares traded; the volume ratio compares it to its own average.',
        why: 'A move on heavy volume has conviction; the same move on light volume can be noise that fades.',
        console: "Lyra's volume score rewards above-average participation - one of the five components of the setup score.",
        example: 'A breakout on 1.8x average volume is far more trustworthy than one on 0.6x.',
      },
      {
        t: 'Trend vs range',
        summary: 'Trade the regime you are actually in.',
        def: 'A trend is a sustained directional move; a range is sideways chop between support and resistance.',
        why: 'Momentum setups work best in trends; in a range the same signals whipsaw. Knowing the regime sets expectations.',
        console: "Lyra's trend score and the market-regime strip help you tell which regime you are in before acting.",
        example: 'A strong setup inside a tight range may just bounce to the top of the range, not break out.',
      },
    ],
  },
  advanced: {
    blurb: 'Edge + discipline - the gap between being right and being profitable.',
    topics: [
      {
        t: 'Divergences',
        summary: 'When price and RSI / MACD disagree.',
        def: 'A divergence is when price makes a new high/low but the indicator does not - a sign momentum is fading.',
        why: 'Divergences often precede reversals; they are an early warning the current move is running out of fuel.',
        console: "Lyra's score delta and the RSI/MACD deltas in the drawer help you spot when momentum is no longer confirming price.",
        example: 'Price makes a higher high but RSI a lower high = bearish divergence; the setup may be weakening despite the price.',
      },
      {
        t: 'Multi-timeframe',
        summary: 'Align the daily trend with the hourly entry.',
        def: 'Multi-timeframe analysis checks the same stock across timeframes so your entry agrees with the bigger trend.',
        why: 'A great hourly setup against a daily downtrend is a trap; alignment massively improves the odds.',
        console: 'Switch the Lyra chart between 1H / 1D / 1W to confirm the higher timeframe agrees before acting.',
        example: 'Hourly recovery + daily uptrend = high conviction. Hourly recovery + daily downtrend = caution.',
      },
      {
        t: 'Position sizing & R',
        summary: 'Risk a fixed unit; think in R-multiples.',
        def: '"R" is the amount you risk per trade (entry to stop). Outcomes are measured in multiples of R, not dollars.',
        why: 'Fixed-R sizing makes results consistent and removes emotion - a +3R winner and a -1R loser are comparable.',
        console: 'Lyra surfaces setups and risk states; you set the size and exit so each trade risks the same planned R.',
        example: 'Risk 1R per trade; a string of -1R losses is survivable, and one +4R winner pays for four of them.',
      },
      {
        t: 'Market regimes',
        summary: 'Risk-on vs risk-off changes everything.',
        def: 'A market regime is the broad backdrop - trending risk-on, choppy, or risk-off / defensive.',
        why: 'The same setup behaves differently by regime; in risk-off even strong setups fail more often.',
        console: "Lyra's market + macro regime strips give the backdrop so you scale conviction to the environment.",
        example: 'A strong setup in a risk-on tape is worth more than the identical setup with the VIX spiking.',
      },
      {
        t: 'Backtest a rule',
        summary: 'Prove an edge before you trust real money to it.',
        def: 'Backtesting runs a rule over historical data to estimate its win rate, average return and drawdown.',
        why: 'It separates a real edge from a story - and shows the drawdowns you would have had to sit through.',
        console: "Lyra's Test a rule page (Strategy Lab) lists the names that match each of seven rule sets now, and does not yet measure how a rule has done (research only).",
        example: 'A 60% win rate with a small average loss can be very profitable - but only if you survive the drawdown.',
      },
    ],
  },
};

const LEVELS: { value: Level; label: string }[] = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
];
const LEVEL_NAME: Record<Level, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced' };
const AFTER: Partial<Record<Level, Level>> = { beginner: 'intermediate', intermediate: 'advanced' };

function normalise(level?: string): Level {
  if (level === 'advanced' || level === 'professional') return 'advanced';
  if (level === 'intermediate') return 'intermediate';
  return 'beginner';
}

const minutes = (n: number) => `${n} ${n === 1 ? 'minute' : 'minutes'}`;

/**
 * Your learning path (learn-path-v3.html): the three levels, and for the chosen one the next step as one card
 * with one button, then the whole path as a list. It opens at the level picked in setup.
 *
 * Beginner is the six lessons of Lyra itself: each row opens its lesson, and Done and Next come from the lesson
 * progress this device keeps, nothing else. The other two levels are ideas to read: nothing records that one
 * was read, so they carry no ticks. An idea opens one tap down, in place of the list, with Back to the path.
 * Opening an idea, walking on to the next and coming back each put the view's top on screen and the focus on it,
 * so nobody is left at the foot of the next idea or with the focus on a button that has gone.
 * The walkthrough is a row of its own under the beginner lessons that opens in place, and opens already showing from
 * /education/path?track=beginner.
 */
export function LearningPath() {
  const progress = useLearnProgress();
  const [active, setActive] = useState<Level>('beginner');
  const [idea, setIdea] = useState<number | null>(null);
  const [showWalkthrough, setShowWalkthrough] = useState(false);
  const [unread, setUnread] = useState(false);
  const view = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  // Only after the reader opened, walked on from or closed an idea: a change of level leaves the focus on its chip.
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    view.current?.focus({ preventScroll: true });
    view.current?.scrollIntoView?.({ block: 'start' });
  }, [idea]);

  function show(next: number | null) {
    moved.current = true;
    setIdea(next);
  }

  /** Reads this device again: whether it can be read, and what it holds, so lessons already done come back with their ticks. */
  function readAgain() {
    window.dispatchEvent(new Event(LEARN_PROGRESS_CHANGED));
    setUnread(learnProgressUnread());
  }

  useEffect(() => {
    let level = normalise(loadOnboardingSummary()?.experienceLevel);
    let walkthrough = false;
    try {
      if (new URLSearchParams(window.location.search).get('track') === 'beginner') {
        level = 'beginner';
        walkthrough = true;
      }
    } catch {
      /* ignore */
    }
    setActive(level);
    setShowWalkthrough(walkthrough);
    setUnread(learnProgressUnread());
  }, []);

  function selectLevel(level: Level) {
    setActive(level);
    setIdea(null);
    setShowWalkthrough(false);
  }

  const topics = PATH[active].topics;
  const opened = idea === null ? undefined : topics[idea];

  if (opened && idea !== null) {
    const next = topics[idea + 1];
    return (
      <div ref={view} tabIndex={-1} role="group" aria-label={opened.t} style={{ scrollMarginTop: 96 }} className="space-y-3 outline-none" data-path-idea>
        <BackRow label="the path" onBack={() => show(null)} />
        <LessonCard label={`${LEVEL_NAME[active]} · ${idea + 1} of ${topics.length}`} line={opened.t} lines={[opened.summary]} />
        <ListCard label="About this idea">
          <PlainRow name="What it is" second={opened.def} />
          <PlainRow name="Why it matters" second={opened.why} />
          <PlainRow name="How Lyra uses it" second={opened.console} />
          <PlainRow name="Example" second={opened.example} />
        </ListCard>
        {next ? (
          <Action wide onClick={() => show(idea + 1)}>{`Next: ${next.t}`}</Action>
        ) : (
          <Action wide onClick={() => show(null)}>Back to the path</Action>
        )}
      </div>
    );
  }

  const all = BEGINNER_LESSONS.length;
  const known = progress !== null && !unread;
  const done = known ? doneInTrack(progress, BEGINNER) : 0;
  const firstOpen = known ? BEGINNER_LESSONS.findIndex((_, index) => !progress.done[lessonKey(BEGINNER.id, index + 1)]) : 0;
  const nextLesson = firstOpen >= 0 ? BEGINNER_LESSONS[firstOpen] : undefined;
  const picture = nextLesson ? lessonPicture(nextLesson) : undefined;
  const after = AFTER[active];
  const first = topics[0];

  return (
    <div ref={view} tabIndex={-1} role="group" aria-label={`${LEVEL_NAME[active]} path`} style={{ scrollMarginTop: 96 }} className="space-y-3 outline-none" data-path-list>
      <Chips label="Level" value={active} onChange={selectLevel} options={LEVELS} />

      {active === 'beginner' ? (
        <>
          {unread ? (
            <>
              <Notice kind="trouble" headline="Your progress could not be read." lines={['Every lesson still opens.']} />
              <Action quiet wide onClick={readAgain}>Try again</Action>
            </>
          ) : nextLesson ? (
            <LessonCard
              label={`${known && done > 0 ? 'Next' : 'Start here'} · ${minutes(nextLesson.minutes)}`}
              line={nextLesson.title}
              picture={picture ? <LessonFigure picture={picture} /> : undefined}
            >
              <div className="px-[16px] pb-[16px]">
                <Action wide href={lessonHref(BEGINNER.id, firstOpen + 1)}>{`Start lesson ${firstOpen + 1}`}</Action>
                <p data-path-count className="mt-[8px] min-h-[18px] text-center text-small text-ink-3">{known ? `${done} of ${all} done` : ''}</p>
              </div>
            </LessonCard>
          ) : (
            <LessonCard label="Beginner" line={`All ${all} done`}>
              <div className="px-[16px] pb-[16px]">
                {after ? <Action wide onClick={() => selectLevel(after)}>{`Go to ${LEVEL_NAME[after]}`}</Action> : null}
                <p data-path-count className="mt-[8px] min-h-[18px] text-center text-small text-ink-3">{`${all} of ${all} done`}</p>
              </div>
            </LessonCard>
          )}

          <ListCard label="Lessons">
            {BEGINNER_LESSONS.map((lesson, index) => {
              const finished = known && Boolean(progress.done[lessonKey(BEGINNER.id, index + 1)]);
              return (
                <PlainRow
                  key={lesson.id}
                  number={index + 1}
                  name={lesson.title}
                  second={minutes(lesson.minutes)}
                  tag={finished ? { label: 'Done', kind: 'good' } : known && index === firstOpen ? { label: 'Next', kind: 'info' } : undefined}
                  href={lessonHref(BEGINNER.id, index + 1)}
                  chevron
                />
              );
            })}
          </ListCard>

          {unread ? null : (
            <ListCard label="Walkthrough">
              {/* A row that opens in place, so a screen reader hears whether the walkthrough is open or shut. */}
              <OpeningRow icon={GraduationCap} group="learn" name="Beginner walkthrough" second={`${WALKTHROUGH_CARDS} cards`} secondStays open={showWalkthrough}>
                <EducationCarousel />
              </OpeningRow>
            </ListCard>
          )}
        </>
      ) : (
        <>
          {first ? (
            <LessonCard label={`Idea 1 of ${topics.length}`} line={first.t} lines={[first.summary]}>
              <div className="px-[16px] pb-[16px]">
                <Action wide onClick={() => show(0)}>Open idea 1</Action>
              </div>
            </LessonCard>
          ) : null}
          <ListCard label="Ideas">
            {topics.map((topic, index) => (
              <PlainRow key={topic.t} number={index + 1} name={topic.t} second={topic.summary} onClick={() => show(index)} chevron />
            ))}
          </ListCard>
        </>
      )}
    </div>
  );
}
