'use client';

import { Check, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Tag } from '@/components/ScreenKit';
import { ChartKeys } from '@/components/ScreenKitCharts';
import { LessonFigure } from '@/components/education/LessonFigure';
import { LessonSketch } from '@/components/education/LessonSketch';
import type { LessonAnswerData, LessonPicture } from '@/lib/lessons';

/**
 * Check yourself, answered with pictures (learn-lessons-new-instruments-b-v3.html). Two ways, both from the question's
 * own data (`src/lib/lessons.ts`):
 *
 * - `pictures`: every answer is a small picture to tap, three side by side, with a letter under it (or the answer's
 *   `says`). The answer's words are not printed: they would give the picture away.
 * - `points`: the question has one picture (`on`) and an answer with a `spot` is a ring to tap on it, measured on the
 *   plot itself. An answer with no spot ("It never fills") is a row under the picture.
 *
 * Each option is a real button, 44px or more, named by the answer's `label`; the pictures are silent. A tap marks that
 * option with a cross or a tick, never colour alone, and a card under the answers says "Not this one" or "Right" and
 * why. A picture answer's `shows` is drawn in that card; a point answer's `shows` takes the place of the question's own
 * picture, with the mistake marked on it. A wrong tap does not give the right answer away, so the reader can try again.
 * No score, and nothing is kept.
 */
export type AnswerMode = 'pictures' | 'points' | 'words';

/** How a question is answered. A half-made set falls back to the written answers; `lesson-picture-answers.test` fails it. */
export function answerMode(card: { answers: LessonAnswerData[]; on?: LessonPicture }): AnswerMode {
  if (card.on) return card.answers.some((answer) => answer.spot) && card.answers.every((answer) => !answer.picture) ? 'points' : 'words';
  return card.answers.every((answer) => answer.picture && !answer.spot) ? 'pictures' : 'words';
}

const RING = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-focus';
const EDGE = { open: 'ring-1 ring-inset ring-line-strong', wrong: 'ring-2 ring-inset ring-negative', right: 'ring-2 ring-inset ring-positive' } as const;
type Marked = keyof typeof EDGE;

/** The tick or the cross in a small disc: the mark a tap leaves, so the answer is never colour alone. */
function Mark({ kind, className = '' }: { kind: 'wrong' | 'right'; className?: string }) {
  const Icon = kind === 'right' ? Check : X;
  return (
    <span aria-hidden data-answer-mark={kind} className={`flex h-[18px] w-[18px] items-center justify-center rounded-full border-2 bg-panel ${kind === 'right' ? 'border-positive text-positive' : 'border-negative text-negative'} ${className}`}>
      <Icon size={10} strokeWidth={3} />
    </span>
  );
}

/**
 * The small shape in a tile: no scale, no words, since a tile is about 80px wide. A price line is drawn between its own
 * top and bottom marks, so three tiles with the same marks share one scale. A sketch is drawn without its words. Any
 * other kind is drawn as the lesson draws it.
 */
function TileShape({ picture }: { picture: LessonPicture }) {
  if (picture.kind === 'line' && picture.points.length > 1) {
    const top = picture.marks[0] ?? Math.max(...picture.points);
    const foot = picture.marks.at(-1) ?? Math.min(...picture.points);
    const y = (value: number) => (top === foot ? 30 : 6 + ((top - value) / (top - foot)) * 48);
    const d = picture.points.map((value, at) => `${at === 0 ? 'M' : 'L'}${(2 + (at / (picture.points.length - 1)) * 78).toFixed(1)} ${y(value).toFixed(1)}`).join(' ');
    return (
      <svg data-tile-shape viewBox="0 0 82 60" className="block h-auto w-full overflow-visible">
        <path d={d} fill="none" className="stroke-ink" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      </svg>
    );
  }
  if (picture.kind === 'sketch') return <LessonSketch size={picture.size} parts={picture.parts} label={picture.label} silent />;
  return <LessonFigure picture={picture} short bare />;
}

type Plot = { left: number; top: number; width: number; height: number };

export function LessonPictureAnswers({
  label,
  answers,
  right,
  picked,
  onPick,
  on,
}: {
  /** The question, for a screen reader: the card shows it as its big line. */
  label: string;
  answers: LessonAnswerData[];
  right: string;
  picked: string | null;
  onPick: (value: string) => void;
  /** The one picture the points sit on. Leave out when each answer is its own picture. */
  on?: LessonPicture;
}) {
  const chosen = answers.find((answer) => answer.value === picked) ?? null;
  const marked = (answer: LessonAnswerData): Marked => (picked !== answer.value ? 'open' : answer.value === right ? 'right' : 'wrong');
  const spoken = (answer: LessonAnswerData) => {
    const how = marked(answer);
    return how === 'open' ? answer.label : `${answer.label}, ${how === 'right' ? 'right' : 'not this one'}`;
  };
  // A point answer's redrawn picture stands where the question's own picture stood.
  const shown = on ? (chosen?.shows ?? on) : undefined;
  const caption = shown?.caption ?? answers[0]?.picture?.caption;
  const first = on ? undefined : answers[0]?.picture;
  const tileKeys = first?.kind === 'sketch' ? first.keys : undefined;
  const sheet = useRef<HTMLDivElement>(null);
  const [plot, setPlot] = useState<Plot | null>(null);

  // The points are placed on the plot itself, measured where it is drawn and again whenever it changes size.
  useEffect(() => {
    const box = sheet.current;
    if (!box) return;
    const drawn = box.querySelector('[data-marked-chart]') ?? box.querySelector('svg');
    if (!drawn) return;
    const measure = () => {
      const outer = box.getBoundingClientRect();
      const inner = drawn.getBoundingClientRect();
      // Nothing laid out yet: leave the points on the sheet's own hundredths.
      setPlot(inner.width > 0 && inner.height > 0 ? { left: inner.left - outer.left, top: inner.top - outer.top, width: inner.width, height: inner.height } : null);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(measure);
    watch.observe(box);
    return () => watch.disconnect();
  }, [shown]);

  const press = (answer: LessonAnswerData) => ({ type: 'button' as const, 'aria-label': spoken(answer), 'aria-pressed': picked === answer.value, onClick: () => onPick(answer.value) });

  return (
    <div data-picture-answers={on ? 'points' : 'pictures'}>
      <div role="group" aria-label={label} className="terminal-panel rounded-card p-[16px]">
        {shown ? (
          <>
            <div ref={sheet} className="relative">
              {/* Nobody presses or hears the picture: the rings carry the names. */}
              <span aria-hidden className="pointer-events-none block">
                <LessonFigure picture={shown} bare />
              </span>
              {answers.map((answer) => {
                if (!answer.spot) return null;
                const [x, y] = answer.spot;
                const how = marked(answer);
                return (
                  <button
                    key={answer.value}
                    {...press(answer)}
                    data-answer-spot={how}
                    style={plot ? { left: plot.left + (x / 100) * plot.width, top: plot.top + (y / 100) * plot.height } : { left: `${x}%`, top: `${y}%` }}
                    className={`absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full outline-offset-2 ${RING} ${
                      how === 'open' ? 'border-[1.5px] border-dashed border-blue bg-blue-tint/70' : how === 'right' ? 'border-2 border-positive bg-positive/[0.14]' : 'border-2 border-negative bg-negative/[0.14]'
                    }`}
                  >
                    {/* A tapped ring stays see-through: the redrawn picture marks the mistake at this very spot. */}
                    {how === 'open' ? <span aria-hidden className="h-[9px] w-[9px] rounded-full border-2 border-ink bg-panel" /> : <Mark kind={how} />}
                  </button>
                );
              })}
            </div>
            {answers.some((answer) => !answer.spot) ? (
              <ul className="mt-[8px] grid gap-[8px]">
                {answers.map((answer) => {
                  if (answer.spot) return null;
                  const how = marked(answer);
                  return (
                    <li key={answer.value}>
                      <button {...press(answer)} data-answer-row={how} className={`flex min-h-[48px] w-full items-center justify-center gap-[8px] rounded-control px-[12px] text-small font-semibold text-ink ${EDGE[how]} -outline-offset-2 ${RING}`}>
                        {answer.says ?? answer.label}
                        {how === 'open' ? null : <Mark kind={how} />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </>
        ) : (
          <ul className="grid grid-cols-3 gap-[8px]">
            {answers.map((answer, place) => {
              const how = marked(answer);
              return (
                <li key={answer.value} data-answer-tile={how} className={`relative grid min-h-[88px] content-start justify-items-center gap-[4px] rounded-control p-[6px] ${EDGE[how]}`}>
                  {/* Silent: the button over it carries the name, and the caption is said once under the set. */}
                  <span aria-hidden className="pointer-events-none block w-full">
                    <TileShape picture={answer.picture!} />
                  </span>
                  <span aria-hidden className="text-center text-small font-semibold text-ink-2">
                    {answer.says ?? 'ABC'[place] ?? String(place + 1)}
                  </span>
                  {how === 'open' ? null : <Mark kind={how} className="absolute right-[4px] top-[4px]" />}
                  {/* The whole tile is the button: it lies over the picture and its letter, and is what a reader hears. */}
                  <button {...press(answer)} className={`absolute inset-0 min-h-11 rounded-control -outline-offset-2 ${RING}`} />
                </li>
              );
            })}
          </ul>
        )}
        {/* A tile draws no words, so what its colours stand for is said once, under the set. */}
        {tileKeys ? <div className="mt-[8px]"><ChartKeys label="Lines in the pictures" keys={tileKeys} /></div> : null}
      </div>
      {caption ? <p className="mt-[4px] text-xs text-ink-3">{caption}</p> : null}
      {/* Always in the page, so a screen reader hears the reply when it arrives. */}
      <div role="status" className="mt-[12px]">
        {chosen ? (
          <section data-answer-reply className="terminal-panel rounded-card p-[16px]">
            <p>{chosen.value === right ? <Tag kind="good">Right</Tag> : <Tag kind="plain">Not this one</Tag>}</p>
            <p className="mt-[8px] text-body text-ink">{chosen.why}</p>
            {chosen.shows && !on ? (
              <div className="mt-[16px]">
                <LessonFigure picture={chosen.shows} />
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}
