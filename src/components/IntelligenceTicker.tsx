'use client';

import { DataMark } from '@/components/phone/DataLabel';

import Link from 'next/link';
import { type IntelligenceItem, type Sentiment } from '@/lib/intelligence';
import { TickerLogo } from '@/components/TickerLogo';
import { TapePause, useTapePause } from '@/components/TapePause';

/**
 * Intelligence ticker-tape - a continuous right-to-left marquee of ticker-tagged
 * market intelligence, sitting under the market-regime bar so signals stream over
 * the data. Pauses on hover and from its pause button. Under reduced motion it stands still and
 * scrolls by hand.
 *
 * Honesty rule (2026-08-14 audit): the tape takes the resolved feed + provenance as
 * props - it used to hardcode the bundled demo feed and stream fabricated Goldman/
 * Reuters headlines under a pulsing green dot on live pages. Live rows stream as
 * intelligence; sample rows stream only on the demo tour under a Sample chip; a
 * live/solo page with no feed renders nothing (an empty strip only said it was empty).
 */

const SENTIMENT_DOT: Record<Sentiment, string> = {
  positive: 'bg-positive',
  neutral: 'bg-ink-3',
  negative: 'bg-negative',
};

/** `copy` marks the loop's second pass: hidden from screen readers and the tab order, so each item is read once. */
function TapeItem({ item, copy = false }: { item: IntelligenceItem; copy?: boolean }) {
  return (
    <Link
      href="/intelligence"
      aria-hidden={copy || undefined}
      tabIndex={copy ? -1 : undefined}
      className="inline-flex min-h-11 shrink-0 items-center gap-2 border-r border-line px-4 transition hover:bg-line/30"
    >
      <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${SENTIMENT_DOT[item.sentiment]}`} />
      <TickerLogo symbol={item.tickers[0]} size={14} />
      {/* Two names at most, then a count: a headline tagged with fifteen names was a line of tickers. */}
      <span className="font-mono text-xs font-semibold text-ink">
        {item.tickers.slice(0, 2).join(' ')}{item.tickers.length > 2 ? ` +${item.tickers.length - 2}` : ''}
      </span>
      <span className="font-mono text-xs uppercase tracking-[0.1em] text-ink-3">{item.category}</span>
      <span className="text-xs text-ink-2">{item.headline}</span>
    </Link>
  );
}

export function IntelligenceTicker({
  feed,
  source = 'sample',
  pageMode = 'demo',
}: {
  feed?: IntelligenceItem[] | null;
  /** Provenance of the feed - 'sample' is the bundled demo set. */
  source?: 'live' | 'sample' | 'unavailable';
  /** The page's data mode - sample headlines may only stream on the demo tour. */
  pageMode?: 'demo' | 'solo' | 'supabase';
}) {
  const { paused, toggle } = useTapePause();
  const isLive = source === 'live';
  const items = feed && (isLive || pageMode === 'demo') ? feed : [];

  // An empty strip takes a row of the home screen to say it is empty, so it is left out (row 454, V4-134).
  if (items.length === 0) return null;

  return (
    <div data-paused={paused || undefined} className="intel-marquee terminal-panel relative flex items-center overflow-hidden rounded-panel">
      {/* Fixed left label - the tape scrolls behind it */}
      <div className="z-20 flex shrink-0 items-center gap-1.5 border-r border-line bg-chrome px-3 py-1.5">
        <span className={`h-1.5 w-1.5 rounded-full ${isLive ? 'animate-pulse bg-positive' : 'bg-accent'}`} />
        <span className="font-mono text-xs font-semibold uppercase tracking-[0.16em] text-pending">News</span>
        {!isLive && (
          <DataMark kind="sample" />
        )}
      </div>

      {/* Scrolling track (items duplicated for a seamless loop) */}
      <div className="no-scrollbar relative min-w-0 flex-1 overflow-hidden motion-reduce:overflow-x-auto">
        <div className="intel-track flex w-max items-center">
          {[...items, ...items].map((item, i) => (
            <TapeItem key={`${item.id}-${i}`} item={item} copy={i >= items.length} />
          ))}
        </div>
        {/* Right edge fade */}
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l from-chrome to-transparent" />
      </div>
      <TapePause name="News" paused={paused} onToggle={toggle} />
    </div>
  );
}
