'use client';

import { useEffect, useState } from 'react';
import { Compass, GraduationCap, Network, type LucideIcon } from 'lucide-react';
import { Action, HeadlineFigure, ListCard, PlainRow, kitLabelClass, type TileGroup } from '@/components/ScreenKit';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { LessonCard, LessonJourney, WeekDots } from '@/components/ScreenKitCards';
import { ChipLinks, ConfirmSheet } from '@/components/ScreenKitForms';
import { LEARN_PROGRESS_CHANGED, clearLearnProgress, doneInTrack, lessonKey, lessonsLearned, loadLearnProgress, localDay, nextLesson, thisWeek, type LearnProgress } from '@/lib/learn-progress';
import { LessonFigure } from '@/components/education/LessonFigure';
import { TRACKS, lessonHref, lessonPicture, trackHref, type Track } from '@/lib/lessons';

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

export const lessonsWord = (n: number) => `${n} ${n === 1 ? 'lesson' : 'lessons'}`;

/**
 * Learn's Today card (learn-home-v3.html): the next lesson not done on this device, the lesson's own
 * picture (its place in the track where it has none), and the screen's one button.
 */
export function TodayCard() {
  const progress = useLearnProgress();
  const today = progress ? nextLesson(progress) : { track: TRACKS[0]!, n: 1 };
  if (!today) {
    return (
      <section aria-label="Today's lesson" className="terminal-panel rounded-panel">
        <div className="p-[16px]">
          {/* A label, not running copy: outside a paragraph it keeps the drawn 12px on a phone. */}
          <div className={kitLabelClass}>Today</div>
          <h2 className="mt-[4px] text-title font-bold leading-[1.15] tracking-[-0.01em] text-ink">Every lesson so far is done.</h2>
          <p className="mt-[2px] text-sub font-medium text-ink-2">New lessons join as they are written.</p>
        </div>
        <div className="px-[16px] pb-[16px]">
          <Action wide href="/education/progress">
            See your progress
          </Action>
        </div>
      </section>
    );
  }
  const lesson = today.track.lessons[today.n - 1]!;
  const picture = lessonPicture(lesson);
  const first = progress !== null && lessonsLearned(progress) === 0;
  const lessons = today.track.lessons.map((each, index) => ({ name: each.title, done: Boolean(progress?.done[lessonKey(today.track.id, index + 1)]) }));
  return (
    <section aria-label="Today's lesson" className="terminal-panel rounded-panel">
      <div className="p-[16px]">
        <div className={kitLabelClass}>Today · {lesson.minutes} minutes</div>
        <h2 className="mt-[4px] text-title font-bold leading-[1.15] tracking-[-0.01em] text-ink">{lesson.title}</h2>
        <p className="mt-[2px] text-sub font-medium text-ink-2">
          {today.track.title} · lesson {today.n} of {today.track.lessons.length}
        </p>
      </div>
      <div className="px-[16px]">
        {picture ? <LessonFigure picture={picture} short /> : <LessonJourney track={today.track.title} lessons={lessons} current={today.n - 1} />}
      </div>
      <div className="px-[16px] pb-[16px] pt-[8px]">
        <Action wide href={lessonHref(today.track.id, today.n)}>
          {first ? 'Start lesson 1' : "Start today's lesson"}
        </Action>
      </div>
    </section>
  );
}

/** Each written track's tile on Learn (learn-home.html): its icon, and the Explore group it takes its colour from. */
const TRACK_TILE: Record<string, { icon: LucideIcon; group: TileGroup }> = {
  'lyra-itself': { icon: Compass, group: 'learn' },
  'how-markets-fit-together': { icon: Network, group: 'desk' },
};
const ANY_TRACK: { icon: LucideIcon; group: TileGroup } = { icon: GraduationCap, group: 'learn' };

/** Learn's Tracks card: each written track with its tile, how many of its lessons are done on this device and the bar, and Done when all are. */
export function TracksCard() {
  const progress = useLearnProgress();
  return (
    <ListCard title="Tracks">
      {TRACKS.map((track) => {
        const done = progress ? doneInTrack(progress, track) : 0;
        const all = track.lessons.length;
        const tile = TRACK_TILE[track.id] ?? ANY_TRACK;
        return (
          <PlainRow
            key={track.id}
            name={track.title}
            second={`${done} of ${lessonsWord(all)}`}
            progress={all ? done / all : 0}
            icon={tile.icon}
            group={tile.group}
            tag={all > 0 && done === all ? { label: 'Done', kind: 'good' } : undefined}
            href={trackHref(track.id)}
            chevron
          />
        );
      })}
    </ListCard>
  );
}

/**
 * One track open (learn-home.html): how much of it is done on this device and what it is for, its lessons
 * in order (Done, or Next for the first one not done), its topic pages, and the way in. Until this device
 * is read the label counts the lessons and says nothing about how many are done.
 */
export function TrackLessons({ track, topics = [] }: { track: Track; topics?: { label: string; href: string }[] }) {
  const progress = useLearnProgress();
  const all = track.lessons.length;
  const firstOpen = track.lessons.findIndex((_, i) => !progress?.done[lessonKey(track.id, i + 1)]);
  const done = progress ? doneInTrack(progress, track) : 0;
  return (
    <>
      <LessonCard
        label={`Track · ${progress ? `${done} of ${all} done` : lessonsWord(all)}`}
        line={track.about}
        progress={all ? done / all : 0}
      />
      <ListCard label="Lessons">
        {track.lessons.map((lesson, index) => {
          const finished = Boolean(progress?.done[lessonKey(track.id, index + 1)]);
          return (
            <PlainRow
              key={lesson.title}
              number={index + 1}
              name={lesson.title}
              second={`About ${lesson.minutes} minutes`}
              tag={finished ? { label: 'Done', kind: 'good' } : progress && index === firstOpen ? { label: 'Next', kind: 'info' } : undefined}
              href={lessonHref(track.id, index + 1)}
              chevron
            />
          );
        })}
      </ListCard>
      <ChipLinks title="Topics in this track" items={topics} />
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
    <div className="space-y-[12px]">
      {/* One card, as drawn: the figure, then this week under its own title, then (with nothing done
          yet) the one button. The week keeps its own name for a screen reader. */}
      <section aria-label="Learned so far" className="terminal-panel rounded-panel">
        <div className="p-[16px]">
          <HeadlineFigure label="Learned so far" value={String(learned)} unit={learned === 1 ? 'lesson' : 'lessons'} note={learned === 0 ? 'Three minutes is enough to start.' : 'Nicely done, and keep it easy.'} />
        </div>
        <section aria-labelledby="learn-this-week">
          <h2 id="learn-this-week" className="px-[16px] pb-[8px] text-body font-[650] text-ink">
            This week
          </h2>
          {/* The kit's week: a dot for each day with a finished lesson, today marked, read as words. */}
          <div className="px-[16px] pb-[14px]">
            <WeekDots days={week.map((d) => ({ day: d.day, learned: d.learned, today: d.date === today }))} />
          </div>
        </section>
        {learned === 0 && next ? (
          <div className="px-[16px] pb-[16px]">
            <Action wide href={lessonHref(next.track.id, next.n)}>
              Start lesson 1
            </Action>
          </div>
        ) : null}
      </section>
      {/* Learn's own Tracks card: each track's tile, its bar and Done, so the two pages never disagree. */}
      <TracksCard />
      {/* Next is drawn only once something is done; before that the button above is the way in. */}
      {learned > 0 && next ? (
        <ListCard title="Next">
          <PlainRow name={next.track.lessons[next.n - 1]!.title} second={`${next.track.title} · ${next.track.lessons[next.n - 1]!.minutes} minutes`} href={lessonHref(next.track.id, next.n)} chevron tall />
        </ListCard>
      ) : null}
      <ListCard label="Level">
        {/* The level choice (learn-progress.html's Level row): the three levels and each one's topics, on their own page. */}
        <PlainRow name="Level" value={level ?? ''} href="/education/path" chevron tall />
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
