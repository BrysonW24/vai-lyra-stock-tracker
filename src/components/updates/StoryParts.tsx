'use client';

import { useEffect, useState } from 'react';
import { ListCard, TextAction } from '@/components/ScreenKit';
import { CheckDots, DatesLine, seriesSlots, type DateDot } from '@/components/ScreenKitCharts';
import { Outline } from '@/components/updates/OneRead';
import { dayLabel, localDayIso } from '@/lib/local-day';
import { loadLocalHoldings } from '@/lib/local-portfolio';
import { loadLocalWatchlist } from '@/lib/local-watchlist';
import { composeStory } from '@/lib/market-story/compose';
import { shiftDay, type StoryPayload } from '@/lib/market-story/load';
import type { Fact, Story } from '@/lib/market-story/types';

/** "What is next" looks this far ahead, as the story does. */
const NEXT_DAYS = 14;
const DAY_MS = 86_400_000;

const dayOf = (fact: Fact): string | null => {
  const date = fact.values.date;
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(date) ? date.slice(0, 10) : null;
};

/**
 * The day or days a line's sources published it, in the story's zone: "published Wed 23 Dec", or the first
 * and last day when they differ. Empty when no source carries a published time, so nothing is claimed.
 */
export function publishedWords(fact: Fact, zone: string): string {
  const days = [fact.source, ...(fact.moreSources ?? [])]
    .map((source) => (source.publishedAt ? Date.parse(source.publishedAt) : Number.NaN))
    .filter(Number.isFinite)
    .map((at) => localDayIso(new Date(at), zone))
    .sort();
  const first = days[0];
  const last = days.at(-1);
  if (!first || !last) return '';
  return first === last ? `published ${dayLabel(first)}` : `published ${dayLabel(first)} to ${dayLabel(last)}`;
}

/** Every source behind a fact, once each. */
const sourcesOf = (fact: Fact): string[] => [...new Set([fact.source, ...(fact.moreSources ?? [])].map((source) => source.name).filter(Boolean))];

/**
 * Where sources agree and what is next, as updates-one-read-b-v3.html draws them: the two parts of the
 * market story (src/lib/market-story) that are not figures. Each line is a stored fact with its sources
 * named; the links are on /story. `today` is the reader's own day, YYYY-MM-DD.
 */
export function StoryPartsView({ story, today }: { story: Story; today: string }) {
  const agree = story.beats.find((beat) => beat.beat === 'agree');
  const next = story.beats.find((beat) => beat.beat === 'next');
  const dated = (next?.facts ?? []).flatMap((fact) => {
    const day = dayOf(fact);
    return day ? [{ fact, day }] : [];
  });
  const slots = seriesSlots(dated.map(({ fact }) => fact.id));
  const start = Date.parse(`${today}T12:00:00Z`);
  const dots: DateDot[] = dated.flatMap(({ fact, day }) => {
    const slot = slots.get(fact.id);
    // The first date's colour is slot 0: only a date with no slot at all is left out.
    return slot !== undefined ? [{ name: fact.text, at: (Date.parse(`${day}T12:00:00Z`) - start) / (NEXT_DAYS * DAY_MS), slot }] : [];
  });
  return (
    <>
      <ListCard title="Where sources agree">
        {agree && agree.facts.length > 0 ? (
          agree.facts.map((fact) => {
            const sources = sourcesOf(fact);
            // A reported line says when it was published, beside who published it.
            // With no published time, the day Lyra read it.
            const readAt = fact.source.readAt ?? fact.observedAt;
            const day = publishedWords(fact, story.timeZone) || (readAt && Number.isFinite(Date.parse(readAt)) ? `read ${dayLabel(localDayIso(new Date(readAt), story.timeZone))}` : '');
            return (
              <li key={fact.id} className="flex min-h-[44px] items-center gap-3 border-t border-line py-[10px] first:border-t-0">
                <CheckDots passed={sources.length} total={sources.length} quiet />
                <div className="min-w-0">
                  <p className="text-sub text-ink">{fact.text}</p>
                  <p className="text-xs text-ink-3">{[sources.join(', '), day].filter(Boolean).join(' · ')}</p>
                </div>
              </li>
            );
          })
        ) : (
          <li className="py-[10px] text-sub text-ink-3">{agree?.emptyNote ?? 'No names or themes where several independent sources agree yet.'}</li>
        )}
      </ListCard>
      <ListCard title="What is next">
        <li className="pb-[6px] text-xs text-ink-3">The next two weeks</li>
        {dots.length > 0 ? (
          <li className="pb-[6px]">
            <DatesLine
              dots={dots}
              ticks={[{ text: 'Today', at: 0 }, { text: dayLabel(shiftDay(today, NEXT_DAYS)), at: 1 }]}
              label={`${dots.length} dated ${dots.length === 1 ? 'event' : 'events'} in the next two weeks`}
            />
          </li>
        ) : null}
        {next && next.facts.length > 0 ? (
          next.facts.map((fact) => {
            const day = dayOf(fact);
            return (
              <li key={fact.id} className="min-h-[44px] border-t border-line py-[10px]">
                <p className="text-sub text-ink">{fact.text}</p>
                <p className="text-xs text-ink-3">{[day ? dayLabel(day) : null, fact.source.name].filter(Boolean).join(' · ')}</p>
              </li>
            );
          })
        ) : (
          <li className="py-[10px] text-sub text-ink-3">Nothing dated in the next two weeks for your names.</li>
        )}
      </ListCard>
      <TextAction label="See each source" href="/story" />
    </>
  );
}

/**
 * The two cards in outline while the story's facts are read (the drawing's loading frame): their titles,
 * the line of dates and one row each, so what is under them moves as little as it can when the facts arrive.
 * How many rows there will be cannot be known ahead, so a day with more than one still grows by those rows.
 */
export function StoryOutlines() {
  const row = (
    <li aria-hidden className="grid min-h-[44px] content-center gap-[6px] py-[10px]">
      <Outline className="h-[12px] w-[70%]" />
      <Outline className="h-[10px] w-[45%]" />
    </li>
  );
  return (
    <>
      <ListCard title="Where sources agree">{row}</ListCard>
      <ListCard title="What is next">
        <li className="pb-[6px] text-xs text-ink-3">The next two weeks</li>
        {/* The line of dates, which is drawn whenever anything is dated. */}
        <li aria-hidden className="pb-[6px]"><Outline className="h-[42px] w-full" /></li>
        {row}
      </ListCard>
      <div aria-hidden className="min-h-11" />
    </>
  );
}

type Got = { state: 'loading' } | { state: 'error' } | { state: 'ready'; story: Story; today: string };

/** Reads the story's stored facts, as the story page does, and draws its two parts. A book kept on the device stays on it. */
export function StoryParts() {
  const [got, setGot] = useState<Got>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const res = await fetch('/api/market-story', { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const payload = (await res.json()) as StoryPayload;
        const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Australia/Sydney';
        const solo = payload.mode === 'solo';
        const held = solo ? loadLocalHoldings().map((holding) => holding.symbol.toUpperCase()) : payload.held;
        const watched = solo ? loadLocalWatchlist().map((row) => row.symbol.toUpperCase()) : payload.watched;
        const now = new Date(payload.now);
        const story = composeStory({ ...payload, solo, now, timeZone, held, watched });
        if (live) setGot({ state: 'ready', story, today: localDayIso(now, timeZone) });
      } catch {
        if (live) setGot({ state: 'error' });
      }
    })();
    return () => {
      live = false;
    };
  }, []);
  if (got.state === 'loading') return <StoryOutlines />;
  // "Could not look" is never "there is none".
  if (got.state === 'error') return <p className="text-xs text-ink-3">Where sources agree and what is next could not be read just now.</p>;
  return <StoryPartsView story={got.story} today={got.today} />;
}
