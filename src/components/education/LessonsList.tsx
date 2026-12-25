'use client';

import Link from 'next/link';
import { LocalTime } from '@/components/LocalTime';
import { Action, Notice } from '@/components/ScreenKit';
import { CheckDots } from '@/components/ScreenKitCharts';
import { PageHeader } from '@/components/ScreenKitForms';
import { useLearnProgress } from '@/components/education/LearnProgressViews';
import { useProgressUnread } from '@/components/education/LessonsLine';
import { LessonThumb } from '@/components/education/LessonThumb';
import { doneInTrack, lessonKey, lessonsLearned, type LearnProgress } from '@/lib/learn-progress';
import { LESSON_COUNT, TRACKS, lessonHref, lessonPicture, shownNumber, type Lesson, type Track } from '@/lib/lessons';

const CARD = 'terminal-panel rounded-panel';

/** Filled for done, a ring for not done: the shape says it, and the colour is the same for both. */
const Mark = ({ done }: { done: boolean }) => <CheckDots passed={done ? 1 : 0} total={1} quiet />;

/** How much of the whole list is done, and what the two marks mean. */
function DoneCard({ done }: { done: number }) {
  return (
    <section aria-label="How far you are" className={CARD}>
      <div className="px-[16px] pt-[28px]">
        {/* The line under the page's name says the same in words. */}
        <div aria-hidden className="h-[8px] overflow-hidden rounded-full bg-well">
          <div data-done-bar className="h-full rounded-full bg-positive" style={{ width: `${LESSON_COUNT ? (done / LESSON_COUNT) * 100 : 0}%` }} />
        </div>
      </div>
      <ul aria-label="What the marks mean" className="flex flex-wrap gap-x-[12px] gap-y-[4px] px-[16px] pb-[12px] pt-[6px] text-small text-ink-2">
        <li className="inline-flex min-h-[24px] items-center gap-[6px]"><Mark done /> Done</li>
        <li className="inline-flex min-h-[24px] items-center gap-[6px]"><Mark done={false} /> Not done</li>
      </ul>
    </section>
  );
}

/** One lesson: its own picture small, its title, the number its own page shows and its mark. `done` is null until this device has said. */
function LessonTile({ track, lesson, n, done }: { track: Track; lesson: Lesson; n: number; done: boolean | null }) {
  const picture = lessonPicture(lesson);
  return (
    <li className="flex min-w-0">
      <Link href={lessonHref(track.id, n)} prefetch={false} className="grid min-h-11 w-full min-w-0 content-between gap-[6px] rounded-control border border-line p-[8px] transition hover:bg-well">
        <span className="grid min-w-0 gap-[6px]">
          {picture ? <LessonThumb picture={picture} /> : null}
          <span className="break-words text-sub font-semibold text-ink">{lesson.title}</span>
        </span>
        <span className="flex min-h-[16px] items-center justify-between gap-[8px] text-small tabular-nums text-ink-3">
          <span><span className="sr-only">Lesson </span>{shownNumber(track, n)}</span>
          {done === null ? null : (
            <>
              <Mark done={done} />
              <span className="sr-only">{done ? 'Done' : 'Not done'}</span>
            </>
          )}
        </span>
      </Link>
    </li>
  );
}

function TrackCard({ track, progress }: { track: Track; progress: LearnProgress | null }) {
  const all = track.lessons.length;
  const count = progress ? `${doneInTrack(progress, track)} of ${all} done` : `${all} lessons`;
  return (
    <section aria-label={track.title} className={CARD}>
      <h2 className="px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">{track.title}</h2>
      <p className="px-[16px] pb-[12px] text-sub text-ink-2">{track.about.replace(/\.$/, '')} · {count}</p>
      <ul className="grid grid-cols-2 gap-[8px] px-[16px] pb-[12px]">
        {track.lessons.map((lesson, index) => (
          <LessonTile
            key={lesson.id}
            track={track}
            lesson={lesson}
            n={index + 1}
            done={progress ? Boolean(progress.done[lessonKey(track.id, index + 1)]) : null}
          />
        ))}
      </ul>
    </section>
  );
}

/**
 * Every written lesson as a tile led by its own picture, in its track (learn-lessons-list-visual-v3.html). Done comes
 * only from the progress this device keeps, so until it is read, and where it cannot be, the tiles carry no mark
 * and the counts say how many lessons there are and nothing about how many are done.
 */
export function LessonsList() {
  const read = useLearnProgress();
  const unread = useProgressUnread();
  const progress = unread ? null : read;
  const done = progress ? lessonsLearned(progress) : 0;
  const first = TRACKS[0];
  return (
    <>
      <PageHeader title="Lessons" sub={progress ? `${done} of ${LESSON_COUNT} done` : `${LESSON_COUNT} lessons`} backHref="/education" />
      {unread ? (
        <Notice
          kind="caution"
          headline="Your progress could not be read just now"
          lines={['Every lesson still opens.']}
          facts={[<span key="tried">Tried <LocalTime iso={unread} /></span>]}
        />
      ) : (
        <DoneCard done={done} />
      )}
      {TRACKS.map((track) => <TrackCard key={track.id} track={track} progress={progress} />)}
      {progress && done === 0 && first?.lessons[0] ? (
        <Action wide href={lessonHref(first.id, 1)}>Start with {first.lessons[0].title}</Action>
      ) : null}
    </>
  );
}
