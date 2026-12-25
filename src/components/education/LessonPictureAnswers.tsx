'use client';

import { useEffect, useRef, useState } from 'react';
import { Tag } from '@/components/ScreenKit';
import { LessonFigure } from '@/components/education/LessonFigure';
import type { LessonAnswerData, LessonPicture } from '@/lib/lessons';

/**
 * Check yourself, answered with pictures. Two ways, both from the question's own data (`src/lib/lessons.ts`):
 *
 * - `pictures`: every answer is a small picture to tap (three price lines, three payoff shapes).
 * - `points`: the question has one picture (`on`) and every answer is a point on it (`spot`), measured on the plot
 *   itself, so the days and the key under a chart do not move it.
 *
 * Each option is a real button, 44px or more, named by the answer's `label`: the pictures themselves are silent, so a
 * screen reader hears the name and not three charts. A tap shows the answer's one-line why under the options, and its
 * `shows` picture when it has one: the same picture drawn again with the mistake marked. The right option is marked once
 * anything is picked. No score, and nothing is kept: the reader may tap another, as with the written answers.
 */
export type AnswerMode = 'pictures' | 'points' | 'words';

/** How a question is answered. Anything short of a full set of pictures or points falls back to the written answers. */
export function answerMode(card: { answers: LessonAnswerData[]; on?: LessonPicture }): AnswerMode {
  if (card.on && card.answers.every((answer) => answer.spot)) return 'points';
  if (!card.on && card.answers.every((answer) => answer.picture)) return 'pictures';
  return 'words';
}

const RING = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-focus';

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
  const answered = picked !== null;
  const spoken = (answer: LessonAnswerData) => (answered && answer.value === right ? `${answer.label}, the right answer` : answer.label);
  const caption = on?.caption ?? answers[0]?.picture?.caption;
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
  }, [on]);

  return (
    <div data-picture-answers={on ? 'points' : 'pictures'}>
      {on ? (
        <div role="group" aria-label={label} className="terminal-panel rounded-card p-[16px]">
          <div ref={sheet} className="relative">
            {/* Nobody presses or hears the picture: the points carry the names. */}
            <span aria-hidden className="pointer-events-none block">
              <LessonFigure picture={on} bare />
            </span>
            {answers.map((answer, index) => {
              const [x, y] = answer.spot!;
              const isOn = picked === answer.value;
              const isRight = answered && answer.value === right;
              return (
                <button
                  key={answer.value}
                  type="button"
                  aria-label={spoken(answer)}
                  aria-pressed={isOn}
                  onClick={() => onPick(answer.value)}
                  style={plot ? { left: plot.left + (x / 100) * plot.width, top: plot.top + (y / 100) * plot.height } : { left: `${x}%`, top: `${y}%` }}
                  className={`absolute flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 text-sub font-semibold tabular-nums outline-offset-2 ${RING} ${
                    isRight ? 'border-positive bg-positive-tint text-positive' : isOn ? 'border-blue bg-blue-tint text-ink' : 'border-line-strong bg-panel text-ink'
                  }`}
                >
                  {index + 1}
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div role="group" aria-label={label}>
          <ul className="grid gap-[8px] sm:grid-cols-3">
            {answers.map((answer) => {
              const isOn = picked === answer.value;
              const isRight = answered && answer.value === right;
              return (
                <li key={answer.value} className={`relative rounded-card border p-[12px] ${isOn ? 'border-blue bg-blue-tint' : 'border-line-strong bg-panel'}`}>
                  {/* Silent: the button over it carries the name, and the caption is said once under the set. */}
                  <span aria-hidden className="pointer-events-none block">
                    <LessonFigure picture={answer.picture!} short bare />
                  </span>
                  <span aria-hidden className="mt-[8px] flex min-h-[24px] items-center justify-between gap-[8px] text-body font-semibold text-ink">
                    {answer.label}
                    {isRight ? <Tag kind="good">Yes</Tag> : null}
                  </span>
                  {/* The whole box is the button: it lies over the picture and its name, and is what a reader hears. */}
                  <button type="button" aria-label={spoken(answer)} aria-pressed={isOn} onClick={() => onPick(answer.value)} className={`absolute inset-0 min-h-11 rounded-card -outline-offset-2 ${RING}`} />
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {caption ? <p className="mt-[4px] text-xs text-ink-3">{caption}</p> : null}
      {/* Always in the page, so a screen reader hears the reply when it arrives. */}
      <div role="status" className="mt-[12px]">
        {chosen ? (
          <section data-answer-reply className="terminal-panel rounded-card p-[16px]">
            <p className="flex flex-wrap items-center gap-[8px] text-body font-semibold text-ink">
              {chosen.value === right ? null : <Tag kind="caution">Not quite</Tag>}
              {chosen.label}
            </p>
            <p className="mt-[4px] text-sub text-ink-2">{chosen.why}</p>
            {chosen.shows ? (
              <div className="mt-[12px]">
                <LessonFigure picture={chosen.shows} />
              </div>
            ) : null}
          </section>
        ) : null}
      </div>
    </div>
  );
}
