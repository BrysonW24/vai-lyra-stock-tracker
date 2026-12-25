'use client';

import { CircleAlert, RotateCw } from 'lucide-react';
import { Action, ICON, Notice } from '@/components/ScreenKit';

/**
 * The calendar read failed, as explore-calendar.html draws it ("The read failed"): the red notice in the
 * render's own words, and a full-width Try again that loads the page afresh. No made-up date stands in.
 * With the ABS and RBA dates Lyra holds listed under it (`held`), the second line says that instead.
 */
export function CalendarNotRead({ held = false }: { held?: boolean }) {
  return (
    <section aria-label="Data unavailable" className="mx-auto w-full max-w-xl space-y-[12px]">
      <Notice kind="trouble" icon={CircleAlert} headline="Data unavailable" lines={['Lyra could not read the calendar.', held ? 'Only the ABS and RBA dates it holds are below.' : 'Nothing is shown in its place.']} />
      <Action quiet wide onClick={() => window.location.reload()}>
        <RotateCw aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
        Try again
      </Action>
    </section>
  );
}
