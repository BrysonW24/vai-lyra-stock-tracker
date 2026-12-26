import { Activity, ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { Suspense, type ReactNode } from 'react';
import { ICON, IconTile } from '@/components/ScreenKit';
import { MoodArcSmall } from '@/components/market-mood/MoodPictures';
import { dayLabel } from '@/lib/local-day';
import { moodWord, sourcesOf } from '@/lib/market-mood/mood';
import { readMarketMood, type MoodRead } from '@/lib/market-mood/read';

/** The row's edge: the link, its tile and its arrow are there from the first paint and never replaced. */
function Edge({ children }: { children: ReactNode }) {
  return (
    <Link href="/world/mood" data-mood-row className="-mx-[16px] flex h-[76px] items-center gap-[12px] border-t border-line px-[16px]">
      <IconTile icon={Activity} group="discover" row />
      {children}
      <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
    </Link>
  );
}

/**
 * Lines short enough never to wrap at 320. The small arc gives up its room there. The word is as wide as its longest
 * part, and the gaps round it are 6px, not the row's 12: "Very confident" would otherwise push the day past its room.
 */
function Words({ read }: { read?: MoodRead }) {
  const mood = read?.status === 'ok' ? read.latest : null;
  const reading = mood?.reading ?? null;
  const when = !read ? 'Reading' : read.status === 'failed' ? 'Not read just now' : !mood ? 'No reading yet' : reading === null ? `No reading ${dayLabel(mood.as_of)}` : `${dayLabel(mood.as_of)} close`;
  return (
    <>
      <span className="min-w-0 flex-1">
        <span className="block whitespace-nowrap text-body font-semibold text-ink">Market mood</span>
        <span className="block text-small text-ink-3">US shares{mood && reading !== null ? `, ${sourcesOf(mood).replace('Yahoo Finance', 'Yahoo')}` : null}</span>
        <span className="block whitespace-nowrap text-small text-ink-3">{when}</span>
      </span>
      {reading === null ? null : (
        <>
          <span className="-ml-[6px] max-[359px]:hidden"><MoodArcSmall reading={reading} /></span>
          <span className="-mx-[6px] w-min text-right">
            <span className="block text-body font-semibold tabular-nums text-ink">{reading}</span>
            <span className="block text-small leading-[1.3] text-ink-3">{moodWord(reading)}</span>
          </span>
        </>
      )}
    </>
  );
}

/** Market mood as one row of Home's Markets card. It is one height in every state, so nothing under it on Home moves. */
export function MoodRow({ read }: { /** Leave out while it is being read. */ read?: MoodRead }) {
  return <Edge><Words read={read} /></Edge>;
}

async function Loaded() {
  return <Words read={await readMarketMood()} />;
}

/** The row on Home: its figures stream in after the page is drawn. */
export function MoodRowStreamed() {
  return <Edge><Suspense fallback={<Words />}><Loaded /></Suspense></Edge>;
}
