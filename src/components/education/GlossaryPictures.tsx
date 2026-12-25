/**
 * The four terms the glossary draws (learn-glossary-v3.html), each with the kit piece a reader meets on the
 * screens that use the word. Fixed examples that ship with the page: no figure here is live.
 */
import type { ReactNode } from 'react';
import { ScoreMeter } from '@/components/ScreenKit';
import { AgainstIndexChart, ChartKeys, DatesLine, SplitBar } from '@/components/ScreenKitCharts';
import { STRONG_SCORE, WATCH_SCORE } from '@/lib/score-bands';

const EXAMPLE_SCORE = 78;
const EXAMPLE_LEVEL = 180;
/** A price as percent from the level, so the level is the line through the middle. */
const FROM_LEVEL = [-3, -4.5, -5, -3.5, -4, -2, -2.5, -0.5, 1, 0.5, 2.5, 3.5];
const dollars = (percent: number) => `$${Math.round(EXAMPLE_LEVEL * (1 + percent / 100))}`;
const WATCH_WORDS = `${WATCH_SCORE} to under ${STRONG_SCORE}`;
const STRONG_WORDS = `${STRONG_SCORE} to 100`;

export const GLOSSARY_PICTURES: Readonly<Record<string, ReactNode>> = {
  Score: (
    <>
      <ScoreMeter score={EXAMPLE_SCORE} strongAt={STRONG_SCORE} watchAt={WATCH_SCORE} />
      <p className="flex justify-between text-small text-ink-3">
        <span>0</span>
        <span>A score of {EXAMPLE_SCORE}</span>
        <span>100</span>
      </p>
    </>
  ),
  Band: (
    <div className="grid gap-[8px] pt-[4px]">
      <SplitBar
        label={`The scale from 0 to 100, with two bands marked: ${WATCH_WORDS}, and ${STRONG_WORDS}`}
        parts={[
          { name: `Under ${WATCH_SCORE}`, share: WATCH_SCORE, tone: 'off' },
          { name: WATCH_WORDS, share: STRONG_SCORE - WATCH_SCORE, tone: 'other' },
          { name: STRONG_WORDS, share: 100 - STRONG_SCORE, tone: 0 },
        ]}
      />
      <ChartKeys label="The two bands" keys={[{ name: WATCH_WORDS, slot: 'other' }, { name: STRONG_WORDS, slot: 0 }]} />
    </div>
  ),
  Level: (
    <div className="grid gap-[4px] pt-[8px]">
      <AgainstIndexChart
        own={FROM_LEVEL}
        index={FROM_LEVEL.map(() => 0)}
        days={['24 Nov', '23 Dec']}
        format={dollars}
        label={`Example: a price starts under a level of ${dollars(0)} on 24 November and ends over it on 23 December`}
      />
      <ChartKeys label="Lines in the chart" keys={[{ name: 'Price', slot: 'own' }, { name: 'Your level', value: dollars(0), slot: 'index' }]} />
    </div>
  ),
  Reading: (
    <DatesLine
      label="Example: one reading at 9:41pm and a newer one at 10:15pm"
      dots={[{ name: '9:41pm', at: 0.22, slot: 'other' }, { name: '10:15pm', at: 0.78, slot: 0 }]}
      ticks={[{ text: '9:41pm', at: 0.22 }, { text: '10:15pm, newer', at: 0.78 }]}
    />
  ),
};
