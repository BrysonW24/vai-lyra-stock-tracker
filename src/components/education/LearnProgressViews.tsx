'use client';

import { useEffect, useState } from 'react';
import { Action, HeadlineFigure, ListCard, PlainRow } from '@/components/ScreenKit';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { WeekDots } from '@/components/ScreenKitCards';
import { ConfirmSheet } from '@/components/ScreenKitForms';
import { LEARN_PROGRESS_CHANGED, clearLearnProgress, doneInTrack, lessonKey, lessonsLearned, loadLearnProgress, localDay, nextLesson, thisWeek, type LearnProgress } from '@/lib/learn-progress';
import { TRACKS, lessonHref, trackHref, type Track } from '@/lib/lessons';

/**
 * This device's lesson progress, read after the page is on screen (the server cannot see it), so the
 * first paint shows nothing done and then the reader's own. Reading writes nothing.
 */
export function useLearnProgress(): LearnProgress | null {
  const [progress, setProgress] = useState<LearnProgress | null>(null);
  useEffect(() => {
    const read = () => setProgress(loadLearnProgress());
    read();
    window.addEventListener('storage', read);
    window.addEventListener(LEARN_PROGRESS_CHANGED, read);
    return () => {
      window.removeEventListener('storage', read);
      window.removeEventListener(LEARN_PROGRESS_CHANGED, read);
    };
  }, []);
  return progress;
}

const lessonsWord = (n: number) => `${n} ${n === 1 ? 'lesson' : 'lessons'}`;

/** Learn's Tracks card: each written track with how many of its lessons are done on this device. */
export function TracksCard() {
  const progress = useLearnProgress();
  return (
    <ListCard title="Tracks">
      {TRACKS.map((track) => {
        const done = progress ? doneInTrack(progress, track) : 0;
        const all = track.lessons.length;
        return (
          <PlainRow
            key={track.id}
            name={track.title}
            second={`${done} of ${lessonsWord(all)}`}
            value={done === all ? 'Done' : undefined}
            tone="up"
            href={trackHref(track.id)}
            chevron
          />
        );
      })}
    </ListCard>
  );
}

/** A track's lessons in order, each saying Done, or Next for the first one not done. */
export function TrackLessons({ track }: { track: Track }) {
  const progress = useLearnProgress();
  const firstOpen = track.lessons.findIndex((_, i) => !progress?.done[lessonKey(track.id, i + 1)]);
  const done = progress ? doneInTrack(progress, track) : 0;
  return (
    <>
      <ListCard label="Lessons">
        {track.lessons.map((lesson, index) => {
          const finished = Boolean(progress?.done[lessonKey(track.id, index + 1)]);
          return (
            <PlainRow
              key={lesson.title}
              name={`${index + 1}. ${lesson.title}`}
              second={`About ${lesson.minutes} minutes`}
              value={finished ? 'Done' : progress && index === firstOpen ? 'Next' : undefined}
              tone={finished ? 'up' : 'flat'}
              href={lessonHref(track.id, index + 1)}
              chevron
            />
          );
        })}
      </ListCard>
      {firstOpen >= 0 ? (
        <Action block href={lessonHref(track.id, firstOpen + 1)}>
          {done === 0 ? 'Start lesson 1' : `Start lesson ${firstOpen + 1}`}
        </Action>
      ) : (
        <Action quiet wide href="/education">
          Back to Learn
        </Action>
      )}
    </>
  );
}

const LEVEL_WORDS: Record<string, string> = { beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', professional: 'Advanced' };

/**
 * Your progress (learn-progress.html): lessons learned, this week, each track, the next lesson and
 * the level. Encouraging, never nagging: no streak count, no missed-day warning, no comparison with
 * anyone. Kept on this device, and the page says so.
 */
export function ProgressScreen() {
  const progress = useLearnProgress();
  const [level, setLevel] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  useEffect(() => setLevel(LEVEL_WORDS[loadOnboardingSummary()?.experienceLevel ?? ''] ?? 'Beginner'), []);
  if (!progress) return <p className="text-sub text-ink-3">Reading your progress on this device...</p>;
  const learned = lessonsLearned(progress);
  const week = thisWeek(progress);
  const today = localDay(new Date());
  const next = nextLesson(progress);
  return (
    <div className="space-y-3">
      <div className="terminal-panel rounded-panel px-4 py-3">
        <HeadlineFigure label="Learned so far" value={String(learned)} unit={learned === 1 ? 'lesson' : 'lessons'} note={learned === 0 ? 'Three minutes is enough to start.' : 'Nicely done, and keep it easy.'} />
      </div>
      <ListCard title="This week">
        {/* The kit's week: a dot for each day with a finished lesson, today marked, read as words. */}
        <li className="pb-[14px]">
          <WeekDots days={week.map((d) => ({ day: d.day, learned: d.learned, today: d.date === today }))} />
        </li>
      </ListCard>
      <ListCard title="Tracks">
        {TRACKS.map((track) => {
          const done = doneInTrack(progress, track);
          return <PlainRow key={track.id} name={track.title} second={`${done} of ${lessonsWord(track.lessons.length)}`} value={done === track.lessons.length ? 'Done' : undefined} tone="up" href={trackHref(track.id)} chevron />;
        })}
      </ListCard>
      {next ? (
        <ListCard title="Next">
          <PlainRow name={next.track.lessons[next.n - 1]!.title} second={`${next.track.title} · about ${next.track.lessons[next.n - 1]!.minutes} minutes`} href={lessonHref(next.track.id, next.n)} chevron />
        </ListCard>
      ) : null}
      {learned === 0 && next ? (
        <Action block href={lessonHref(next.track.id, next.n)}>
          Start lesson 1
        </Action>
      ) : null}
      <ListCard label="Level">
        <PlainRow name="Level" value={level ?? ''} second="From your setup answers" />
      </ListCard>
      <p className="text-xs text-ink-3">Your progress is kept on this device only.</p>
      {learned > 0 ? (
        <>
          <Action quiet wide onClick={() => setClearing(true)}>
            Clear my progress
          </Action>
          <ConfirmSheet
            open={clearing}
            title="Clear your lesson progress?"
            loss="The lessons marked done on this device will be forgotten."
            lines={['The lessons themselves stay, to take again.', 'Nothing else on this device is touched.']}
            confirmLabel="Clear my progress"
            onConfirm={() => {
              clearLearnProgress();
              setClearing(false);
            }}
            onClose={() => setClearing(false)}
          />
        </>
      ) : null}
    </div>
  );
}
