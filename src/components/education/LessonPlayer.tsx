'use client';

import Link from 'next/link';
import { Check } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Action, EmptyState, NOTICE_LINK, Notice, PlainRow } from '@/components/ScreenKit';
import { SplitBar } from '@/components/ScreenKitCharts';
import { LessonAnswers, PageHeader } from '@/components/ScreenKitForms';
import { LessonFigure } from '@/components/education/LessonFigure';
import { LessonPictureAnswers, answerMode } from '@/components/education/LessonPictureAnswers';
import { getModule, getModuleHref, topicNames } from '@/lib/education';
import { getTrack, lessonHref, trackHref, type Lesson } from '@/lib/lessons';
import { doneInTrack, lessonKey, loadLearnProgress, markLessonDone } from '@/lib/learn-progress';

const BIG = 'text-title font-bold leading-[1.25] tracking-[-0.01em] text-ink';

/** A step for each card, or for each lesson of a track, with the count beside it: under it where a long name leaves no room. */
function Steps({ label, done, of, named = false }: { label: string; done: number; of: number; named?: boolean }) {
  const words = `${done} of ${of}`;
  return (
    <div className="flex flex-wrap items-center gap-x-[8px] gap-y-[4px]">
      <div className="min-w-[120px] flex-1">
        <SplitBar label={`${label} ${words}`} parts={Array.from({ length: of }, (_, step) => ({ name: `${step + 1}`, share: 1, tone: step < done ? 0 : 'off' }))} />
      </div>
      <span aria-hidden className="text-small text-ink-3">{named ? `${label} · ${words}` : words}</span>
    </div>
  );
}

/**
 * One lesson (learn-lesson-v3.html): its cards one at a time under a strip of steps, each idea led by its
 * picture, Next to move on, and the head's back arrow to the card before. A question shows each answer's why and
 * never scores or blocks: the reader may tap another, and Next is always there. The last card is the win.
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
  const [unsaved, setUnsaved] = useState(false);
  const save = useCallback(() => {
    const progress = markLessonDone(trackId, n);
    const track = getTrack(trackId);
    if (track) setDoneCount(doneInTrack(progress, track));
    // A full or blocked store keeps nothing, so what it holds is read back.
    setUnsaved(!loadLearnProgress().done[lessonKey(trackId, n)]);
  }, [trackId, n]);
  useEffect(() => {
    if (won) save();
  }, [won, save]);
  const go = (to: number) => {
    setAt(to);
    toTop();
  };

  const sub = won ? 'Lesson done' : at === 0 ? `${trackTitle} · lesson ${n}` : card!.kind === 'question' ? 'Check yourself' : card!.label;
  return (
    <div className="grid gap-[12px]">
      {at === 0 ? <PageHeader title={lesson.title} sub={sub} backHref={trackHref(trackId)} /> : <PageHeader title={lesson.title} sub={sub} onBack={() => go(at - 1)} />}
      <Steps label="Card" done={at + 1} of={total} />
      {!card ? (
        <>
          {unsaved ? (
            <>
              <Notice kind="caution" headline="Not saved yet" lines={['This device did not keep it, so this lesson may show as not done.']} />
              <Action quiet wide onClick={save}>Try saving again</Action>
            </>
          ) : null}
          <section className="terminal-panel rounded-card">
            <EmptyState icon={Check} group="discover" line={lesson.learned} />
            <div className="px-[16px] pb-[16px]">
              <Steps label={trackTitle} done={doneCount} of={trackLength} named />
            </div>
          </section>
        </>
      ) : card.kind === 'question' ? (
        <>
          <h2 className={BIG}>{card.line}</h2>
          {answerMode(card) === 'words' ? (
            <LessonAnswers label={card.line} answers={card.answers} right={card.right} picked={picked[at] ?? null} onPick={(value) => setPicked((now) => ({ ...now, [at]: value }))} />
          ) : (
            <LessonPictureAnswers label={card.line} answers={card.answers} right={card.right} on={card.on} picked={picked[at] ?? null} onPick={(value) => setPicked((now) => ({ ...now, [at]: value }))} />
          )}
        </>
      ) : (
        <section className="terminal-panel rounded-card p-[16px]">
          {card.kind === 'idea' && card.picture ? <div className="mb-[8px]"><LessonFigure picture={card.picture} /></div> : null}
          <h2 className={BIG}>{card.line}</h2>
          {card.kind === 'idea' ? (
            card.lines.map((text) => <p key={text} className="mt-[8px] text-body">{text}</p>)
          ) : (
            <ul className="mt-[4px]">
              {card.rows.map((row) => <PlainRow key={row.name} name={row.name} second={row.line} />)}
            </ul>
          )}
        </section>
      )}
      {card ? (
        <Action block onClick={() => go(at + 1)}>
          Next
        </Action>
      ) : (
        <>
          {next ? (
            <Action block href={lessonHref(trackId, next.n)}>
              Next: {next.title}
            </Action>
          ) : (
            <Action block href={trackHref(trackId)}>
              Back to {trackTitle}
            </Action>
          )}
          <Action quiet wide href="/education">
            Back to Learn
          </Action>
          {topic ? (
            <p className="text-xs text-ink-3">
              <Link href={getModuleHref(topic.id)} className={NOTICE_LINK}>
                Read more: {topicNames(topic.title).short}
              </Link>
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
