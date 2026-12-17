'use client';

import Link from 'next/link';
import { CalendarDays } from 'lucide-react';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { useLocalContext, weatherIcon } from '@/components/LocalContextBar';
import { HOW_IT_WORKS_PAGE } from '@/lib/how-it-works-links';

/**
 * "Date and weather" on Home: today's date as the title, the city and temperature under it. The city comes from
 * the device time zone; the temperature from Open-Meteo, read in the browser, and credited here. No city found
 * says so. It opens nothing, so it has no arrow.
 */
export function SimpleDateWeather() {
  const { now, ctx } = useLocalContext();
  const date = now ? now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }) : 'Today';
  const place = ctx.city ? [ctx.city, ctx.tempCurrent != null ? `${ctx.tempCurrent}°${ctx.unit}` : null].filter(Boolean).join(' · ') : now ? 'No city found' : undefined;
  return (
    <SimpleSection title={date} icon={ctx.tempCurrent != null ? weatherIcon(ctx.code) : CalendarDays} group="learn" sub={place}>
      {ctx.tempCurrent != null && (
        <p className="pb-1 text-xs text-ink-3" data-weather>
          Weather:{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-ink-2 underline underline-offset-2 hover:text-ink">
            Open-Meteo
          </a>
          {' · '}
          <Link href={HOW_IT_WORKS_PAGE} className="inline-flex min-h-11 items-center text-ink-2 underline underline-offset-2 hover:text-ink">How it works</Link>
        </p>
      )}
    </SimpleSection>
  );
}
