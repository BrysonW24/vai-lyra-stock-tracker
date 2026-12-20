'use client';

import { useEffect, useState } from 'react';
import { Action, PlainRow } from '@/components/ScreenKit';
import { LessonCard, LessonDots, LineChart, WinCard } from '@/components/ScreenKitCards';
import { LessonAnswers, PageHeader } from '@/components/ScreenKitForms';
import { getModule, getModuleHref, topicNames } from '@/lib/education';
import { getTrack, lessonHref, trackHref, type Lesson, type LessonPicture } from '@/lib/lessons';
import { doneInTrack, markLessonDone } from '@/lib/learn-progress';

/** A made-up picture on a card, labelled so nobody takes it for a real share. */
function Picture({ picture }: { picture: LessonPicture }) {
  if ('series' in picture) {
    // A few named lines side by side, to compare which way each went at one chart's height.
    return (
      <figure role="group" aria-label={picture.label}>
        <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${picture.series.length}, minmax(0, 1fr))` }}>
          {picture.series.map((line) => (
            <div key={line.name} className="min-w-0">
              <span className="block text-xs text-ink-2">{line.name}</span>
              <LineChart values={line.values} label={`${line.name}, made up`} tone="range" />
            </div>
          ))}
        </div>
        <figcaption className="mt-[4px] text-xs text-ink-3">Made-up lines, not real markets</figcaption>
      </figure>
    );
  }
  return (
    <figure>
      <LineChart values={picture.values} label={picture.label} level={picture.level ?? null} />
      <figcaption className="mt-[4px] text-xs text-ink-3">Made-up shape, not a real {picture.of ?? 'share'}</figcaption>
    </figure>
  );
}

/**
 * One lesson (learn-lesson.html): its cards one at a time, the dots for where the reader is, Next to
 * move on, and the head's back arrow to the card before. A question shows each answer's why and never
 * scores or blocks: the reader may tap another, and Next is always there. The last card is the win.
 */
export function LessonPlayer({
  trackId,
  trackTitle,
  trackLength,
  n,
  lesson,
  next,
}: {
  trackId: string;
  trackTitle: string;
  trackLength: number;
  n: number;
  lesson: Lesson;
  /** The next lesson in the track, or null after the last. */
  next: { n: number; title: string } | null;
}) {
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<Record<number, string>>({});
  const total = lesson.cards.length + 1;
  const card = lesson.cards[at];
  const topic = lesson.topic ? getModule(lesson.topic) : undefined;
  const toTop = () => document.documentElement.scrollTo?.({ top: 0, behavior: 'instant' });
  // The one write of progress: reaching the win card marks this lesson finished on this device.
  const [doneCount, setDoneCount] = useState(n);
  const won = at === lesson.cards.length;
  useEffect(() => {
    if (!won) return;
    const progress = markLessonDone(trackId, n);
    const track = getTrack(trackId);
    if (track) setDoneCount(doneInTrack(progress, track));
  }, [won, trackId, n]);
  const go = (to: number) => {
    setAt(to);
    toTop();
  };

  return (
    <div className="space-y-3">
      {at === 0 ? <PageHeader title={lesson.title} backHref={trackHref(trackId)} /> : <PageHeader title={lesson.title} onBack={() => go(at - 1)} />}
      <LessonDots count={total} current={at + 1} />
      {card ? (
        card.kind === 'idea' ? (
          <LessonCard
            label={at === 0 ? `${trackTitle} · lesson ${n}` : card.label}
            line={card.line}
            lines={card.lines}
            picture={card.picture ? <Picture picture={card.picture} /> : undefined}
          />
        ) : card.kind === 'list' ? (
          <LessonCard label={at === 0 ? `${trackTitle} · lesson ${n}` : card.label} line={card.line}>
            <ul className="px-[16px] pb-[8px]">
              {card.rows.map((row) => (
                <PlainRow key={row.name} name={row.name} second={row.line} />
              ))}
            </ul>
          </LessonCard>
        ) : (
          <LessonCard label="Check yourself" line={card.line}>
            <LessonAnswers label={card.line} answers={card.answers} right={card.right} picked={picked[at] ?? null} onPick={(value) => setPicked((now) => ({ ...now, [at]: value }))} />
          </LessonCard>
        )
      ) : (
        <WinCard line={lesson.learned} track={{ label: trackTitle, done: doneCount, of: trackLength }} />
      )}
      {card ? (
        <Action block onClick={() => go(at + 1)}>
          Next
        </Action>
      ) : (
        <div className="space-y-2">
          {next ? (
            <Action block href={lessonHref(trackId, next.n)}>
              Next: {next.title}
            </Action>
          ) : (
            <Action block href={trackHref(trackId)}>
              Back to {trackTitle}
            </Action>
          )}
          {topic ? (
            <Action quiet wide href={getModuleHref(topic.id)}>
              More on {topicNames(topic.title).short}
            </Action>
          ) : null}
          <Action quiet wide href="/education">
            Back to Learn
          </Action>
        </div>
      )}
    </div>
  );
}
