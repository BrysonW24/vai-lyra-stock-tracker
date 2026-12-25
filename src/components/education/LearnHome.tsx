'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { LocalTime } from '@/components/LocalTime';
import { Action, Notice, PlainRow, Tag } from '@/components/ScreenKit';
import { WeekDots } from '@/components/ScreenKitCards';
import { SplitBar } from '@/components/ScreenKitCharts';
import { SKELETON } from '@/components/phone/Figure';
import { TodayCard, useLearnProgress } from '@/components/education/LearnProgressViews';
import { doneInTrack, learnProgressUnread, lessonKey, lessonsLearned, localDay, thisWeek, type LearnProgress } from '@/lib/learn-progress';
import { LESSON_COUNT, TRACKS, trackHref } from '@/lib/lessons';

const CARD = 'terminal-panel rounded-panel';
const TITLE = 'px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink';

/** "Thursday 24 Dec" on this device's own clock. The line keeps its height until the device has said. */
export function TodayLine() {
  const [day, setDay] = useState('\u00a0');
  useEffect(() => setDay(new Intl.DateTimeFormat('en-AU', { weekday: 'long', day: 'numeric', month: 'short' }).format(new Date()).replace(',', '')), []);
  return <>{day}</>;
}

/** This week as dots, and how many of the written lessons are done: no days in a row, no missed-day warning. */
function WeekCard({ progress, now = new Date() }: { progress: LearnProgress; now?: Date }) {
  const learned = lessonsLearned(progress);
  const today = localDay(now);
  return (
    <section aria-label="This week" className={CARD}>
      <h2 className={TITLE}>This week</h2>
      <div className="px-[16px] pb-[4px] pt-[4px]">
        <WeekDots days={thisWeek(progress, now).map((d) => ({ day: d.day, learned: d.learned, today: d.date === today }))} />
      </div>
      <ul className="px-[16px]">
        <PlainRow
          name={`${learned} of ${LESSON_COUNT} lessons learned`}
          second={learned === 0 ? 'Three minutes is enough to start' : 'Your progress'}
          href="/education/progress"
          chevron
        />
      </ul>
    </section>
  );
}

/** Each written track as a tile: a strip with one step for each lesson, and how many are done. With no progress to show, the names alone. */
function TrackTiles({ progress }: { progress: LearnProgress | null }) {
  return (
    <section aria-label="Tracks" className={CARD}>
      <h2 className={TITLE}>Tracks</h2>
      <ul className="grid grid-cols-2 gap-[8px] px-[16px] pb-[12px] pt-[4px]">
        {TRACKS.map((track) => {
          const done = progress ? doneInTrack(progress, track) : 0;
          const all = track.lessons.length;
          return (
            <li key={track.id} className="flex min-w-0">
              <Link href={trackHref(track.id)} className="grid min-h-11 w-full min-w-0 content-between gap-[6px] rounded-control border border-line p-[8px] transition hover:bg-well">
                <span className="text-sub font-semibold text-ink">{track.title}</span>
                {progress ? (
                  <>
                    {/* The count under it says the same in words. */}
                    <div aria-hidden>
                      <SplitBar
                        label={`${done} of ${all}`}
                        parts={track.lessons.map((lesson, index) => ({ name: lesson.title, share: 1, tone: progress.done[lessonKey(track.id, index + 1)] ? 0 : 'off' }))}
                      />
                    </div>
                    <span className="flex flex-wrap items-center justify-between gap-x-[8px] gap-y-[2px] text-small text-ink-3">
                      <span>{done} of {all}</span>
                      {all > 0 && done === all ? <Tag kind="good">Done</Tag> : null}
                    </span>
                  </>
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Nothing done, and one fixed week: only their shape is used, so the server and the phone draw the same. */
const NOTHING_DONE: LearnProgress = { v: 1, done: {} };
const ANY_WEEK = new Date(2026, 0, 5);

/** A card's outline while this device is read: the card itself with its words hidden, so it is as tall as what replaces it. */
function Outline({ children, bars }: { children: ReactNode; bars: string[] }) {
  return (
    <div aria-hidden className="relative [&>section>*]:invisible">
      {children}
      <div className="absolute inset-[16px] grid content-between">
        {bars.map((bar) => (
          <span key={bar} data-skeleton className={`block ${SKELETON} ${bar}`} />
        ))}
      </div>
    </div>
  );
}

/**
 * Learn's first page (learn-home-v3.html): today's lesson with its picture and the one button, the week, the
 * tracks, then the reference rows the page hands in. Progress lives on this device, so outlines stand in until
 * it is read, and where it cannot be read the lessons still open.
 */
export function LearnHome({ children }: { children: ReactNode }) {
  const progress = useLearnProgress();
  const [unread, setUnread] = useState<string | null>(null);
  useEffect(() => {
    if (learnProgressUnread()) setUnread(new Date().toISOString());
  }, []);
  const layout = 'grid grid-cols-[minmax(0,1fr)] gap-[12px] xl:grid-cols-2 xl:items-start';
  if (!progress) {
    return (
      <div className={layout}>
        <p role="status" className="sr-only">Reading your progress on this device</p>
        <Outline bars={['h-[12px] w-2/5', 'h-[30px] w-[70%]', 'h-[96px]', 'h-[44px]']}>
          <TodayCard />
        </Outline>
        <Outline bars={['h-[20px] w-[30%]', 'h-[28px]', 'h-[36px]']}>
          <WeekCard progress={NOTHING_DONE} now={ANY_WEEK} />
        </Outline>
        <Outline bars={['h-[20px] w-[30%]', 'h-[60px]']}>
          <TrackTiles progress={NOTHING_DONE} />
        </Outline>
        {children}
      </div>
    );
  }
  if (unread) {
    return (
      <div className="grid gap-[12px]">
        <Notice
          kind="caution"
          headline="Your progress could not be read just now"
          lines={['Every lesson still opens.']}
          facts={[<span key="tried">Tried <LocalTime iso={unread} /></span>]}
        />
        <TrackTiles progress={null} />
        <form action="/education" method="get">
          <Action quiet wide type="submit">Try again</Action>
        </form>
        {children}
      </div>
    );
  }
  return (
    <div className={layout}>
      <TodayCard />
      <WeekCard progress={progress} />
      <TrackTiles progress={progress} />
      {children}
    </div>
  );
}
