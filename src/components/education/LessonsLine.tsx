'use client';

import { useEffect, useState } from 'react';
import { AgainstIndexChart } from '@/components/ScreenKitCharts';
import { SpanSwitch } from '@/components/ScreenKitForms';
import { learnProgressUnread, lessonsOverTime, type LearnProgress } from '@/lib/learn-progress';

/** When this device last failed to give its progress, as an ISO time, or null while it reads well. */
export function useProgressUnread(): string | null {
  const [unread, setUnread] = useState<string | null>(null);
  useEffect(() => {
    if (learnProgressUnread()) setUnread(new Date().toISOString());
  }, []);
  return unread;
}

type Span = '1m' | '3m' | 'all';
const SPAN_DAYS = { '1m': 30, '3m': 90 } as const;

const dayWords = (date: string, month: 'short' | 'long') =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('en-AU', { day: 'numeric', month, timeZone: 'UTC' });

/**
 * Lessons learned as a line that only goes up (learn-progress-v3.html). It needs two days with a lesson
 * finished: before that there is too little to draw and the number stands alone. A shorter time is offered
 * only once there is more than that to show.
 */
export function LessonsLine({ progress }: { progress: LearnProgress }) {
  const [span, setSpan] = useState<Span>('all');
  const every = lessonsOverTime(progress);
  if (!every) return null;
  const shorter = (['1m', '3m'] as const).filter((each) => every.length > SPAN_DAYS[each] + 1);
  const days = span !== 'all' && shorter.includes(span) ? every.slice(-(SPAN_DAYS[span] + 1)) : every;
  const first = days[0]!;
  const last = days[days.length - 1]!;
  return (
    <>
      {shorter.length > 0 ? (
        <div className="px-[16px] pb-[8px]">
          <SpanSwitch
            label="Time shown"
            value={span}
            onChange={setSpan}
            options={[...shorter.map((each) => ({ value: each as Span, label: each.toUpperCase() })), { value: 'all' as Span, label: 'All' }]}
          />
        </div>
      ) : null}
      <div className="px-[16px] pb-[12px] pt-[4px]">
        <AgainstIndexChart
          own={days.map((day) => day.learned)}
          days={[first, days[Math.round((days.length - 1) / 2)]!, last].map((day) => dayWords(day.date, 'short'))}
          format={String}
          label={`Lessons learned, from ${first.learned} on ${dayWords(first.date, 'long')} to ${last.learned} on ${dayWords(last.date, 'long')}`}
        />
      </div>
    </>
  );
}
