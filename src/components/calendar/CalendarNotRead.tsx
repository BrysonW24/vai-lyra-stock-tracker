'use client';

import { CircleAlert, RotateCw } from 'lucide-react';
import { Action, ICON, Notice } from '@/components/ScreenKit';

/**
 * The calendar read failed, as explore-calendar.html draws it ("The read failed"): the red notice in the
 * render's own words, and a full-width Try again that loads the page afresh. No date stands in.
 */
export function CalendarNotRead() {
  return (
    <section aria-label="Data unavailable" className="mx-auto w-full max-w-xl space-y-[12px]">
      <Notice kind="trouble" icon={CircleAlert} headline="Data unavailable" lines={['Lyra could not read the calendar.', 'Nothing is shown in its place.']} />
      <Action quiet wide onClick={() => window.location.reload()}>
        <RotateCw aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
        Try again
      </Action>
    </section>
  );
}
