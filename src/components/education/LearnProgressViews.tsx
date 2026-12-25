'use client';

import { useEffect, useState } from 'react';
import { Activity, ArrowLeftRight, CalendarDays, ChartLine, ClipboardList, Compass, GraduationCap, Landmark, Network, Play, Shapes, Smile, type LucideIcon } from 'lucide-react';
import { Action, HeadlineFigure, ListCard, Notice, PlainRow, kitLabelClass, type TileGroup } from '@/components/ScreenKit';
import { LocalTime } from '@/components/LocalTime';
import { LessonsLine, useProgressUnread } from '@/components/education/LessonsLine';
import { SKELETON } from '@/components/phone/Figure';
import { loadOnboardingSummary } from '@/lib/onboarding-summary';
import { LessonCard, LessonJourney, WeekDots } from '@/components/ScreenKitCards';
import { ChipLinks, ConfirmSheet } from '@/components/ScreenKitForms';
import { LEARN_PROGRESS_CHANGED, clearLearnProgress, doneInTrack, lessonKey, lessonsLearned, loadLearnProgress, localDay, nextLesson, thisWeek, type LearnProgress } from '@/lib/learn-progress';
import { LessonFigure } from '@/components/education/LessonFigure';
import { TRACKS, lessonHref, lessonPicture, shownNumber, trackHref, type Track } from '@/lib/lessons';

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
          {/* A track that carries on from another calls its first lesson 6, so this counts its place without the word. */}
          {`${today.track.title} · ${today.track.startsAt ? '' : 'lesson '}${today.n} of ${today.track.lessons.length}`}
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
  'managing-emotions': { icon: Smile, group: 'practice' },
  'how-markets-behave': { icon: Activity, group: 'desk' },
  'reading-patterns': { icon: ChartLine, group: 'research' },
  'the-calendar': { icon: CalendarDays, group: 'discover' },
  'putting-it-together': { icon: ClipboardList, group: 'practice' },
  'what-you-can-own': { icon: Shapes, group: 'discover' },
  'orders-and-instruments': { icon: ArrowLeftRight, group: 'desk' },
  'dividends-and-tax': { icon: Landmark, group: 'research' },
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
              number={shownNumber(track, index + 1)}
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
          {`Start lesson ${shownNumber(track, firstOpen + 1)}`}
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
 * Your progress (learn-progress-v3.html): lessons learned and their line, this week, the next lesson, each
 * track and the level. Encouraging, never nagging: no streak count, no missed-day warning, no comparison with
 * anyone. Kept on this device, and the page says so.
 */
export function ProgressScreen() {
  const progress = useLearnProgress();
  const [level, setLevel] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const unread = useProgressUnread();
  useEffect(() => setLevel(LEVEL_WORDS[loadOnboardingSummary()?.experienceLevel ?? ''] ?? 'Beginner'), []);
  if (!progress) {
    return (
      <div className="grid gap-[12px]">
        <p role="status" className="sr-only">Reading your progress on this device</p>
        {[['h-[12px] w-2/5', 'h-[38px] w-1/2', 'h-[44px] w-3/5', 'h-[112px]'], ['h-[20px] w-[30%]', 'h-[34px]'], ['h-[20px] w-[30%]', 'h-[52px]']].map((bars, card) => (
          <div key={card} aria-hidden className="terminal-panel grid gap-[12px] rounded-panel p-[16px]">
            {bars.map((bar) => (
              <span key={bar} data-skeleton className={`block ${SKELETON} ${bar}`} />
            ))}
          </div>
        ))}
      </div>
    );
  }
  const levelCard = (
    <ListCard label="Level">
      {/* The level choice: the three levels and each one's topics, on their own page. */}
      <PlainRow name="Level" value={level ?? ''} href="/education/path" chevron tall />
    </ListCard>
  );
  if (unread) {
    return (
      <div className="grid gap-[12px]">
        <Notice
          kind="caution"
          headline="Your progress could not be read just now"
          lines={['Every lesson still opens.']}
          facts={[<span key="tried">Tried <LocalTime iso={unread} /></span>]}
        />
        <form action="/education/progress" method="get">
          <Action quiet wide type="submit">Try again</Action>
        </form>
        {levelCard}
      </div>
    );
  }
  const learned = lessonsLearned(progress);
  const week = thisWeek(progress);
  const today = localDay(new Date());
  const next = nextLesson(progress);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-[12px] xl:grid-cols-2 xl:items-start">
      <section aria-label="Learned so far" className="terminal-panel rounded-panel xl:row-span-2">
        <div className="p-[16px]">
          <HeadlineFigure label="Learned so far" value={String(learned)} unit={learned === 1 ? 'lesson' : 'lessons'} note={learned === 0 ? 'Three minutes is enough to start.' : 'Nicely done, and keep it easy.'} />
        </div>
        <LessonsLine progress={progress} />
        {learned === 0 && next ? (
          <div className="px-[16px] pb-[16px]">
            <Action wide href={lessonHref(next.track.id, next.n)}>
              Start lesson 1
            </Action>
          </div>
        ) : null}
      </section>
      <section aria-label="This week" className="terminal-panel rounded-panel xl:col-start-2">
        <h2 className="px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">This week</h2>
        {/* The kit's week: a dot for each day with a finished lesson, today marked, read as words. */}
        <div className="px-[16px] pb-[12px] pt-[4px]">
          <WeekDots days={week.map((d) => ({ day: d.day, learned: d.learned, today: d.date === today }))} />
        </div>
      </section>
      {/* Next is drawn only once something is done; before that the button above is the way in. */}
      {learned > 0 && next ? (
        <div className="xl:col-start-2">
          <ListCard title="Next">
            <PlainRow icon={Play} group="learn" name={next.track.lessons[next.n - 1]!.title} second={`${next.track.title} · ${next.track.lessons[next.n - 1]!.minutes} minutes`} href={lessonHref(next.track.id, next.n)} chevron />
          </ListCard>
        </div>
      ) : null}
      <section aria-label="Tracks" className="terminal-panel rounded-panel xl:col-start-1">
        <h2 className="px-[16px] pt-[12px] text-body font-[650] text-ink">Tracks</h2>
        <p className="px-[16px] pb-[4px] text-small text-ink-3">Lessons done in each</p>
        <ul className="px-[16px]">
          {TRACKS.map((track) => {
            const done = doneInTrack(progress, track);
            const all = track.lessons.length;
            return <PlainRow key={track.id} name={track.title} value={`${done} of ${all}`} progress={all ? done / all : 0} href={trackHref(track.id)} />;
          })}
        </ul>
      </section>
      <div className="xl:col-start-2">{levelCard}</div>
      <p className="text-xs text-ink-3 xl:col-span-2">Your progress is kept on this device only.</p>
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
