'use client';

import { type IntelligenceItem } from '@/lib/intelligence';
import { HomeTape } from '@/components/HomeTape';

/**
 * The News tape on Home, as revision 3 draws it: the headlines in bold, moving right to left, with a
 * button that holds it. Each headline opens Intelligence, where its names, kind and source are.
 * Under reduced motion it stands still and scrolls by hand.
 *
 * Honesty rule (2026-08-14 audit): the tape takes the resolved feed and where it came from as
 * props. Live headlines stream; sample ones stream only on the demo tour, under a Sample mark; a
 * live or Solo page with no feed draws nothing (an empty strip only said it was empty, row 454).
 */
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
  const isLive = source === 'live';
  const items = feed && (isLive || pageMode === 'demo') ? feed : [];
  if (items.length === 0) return null;

  return (
    <HomeTape
      name="News"
      speed="intel-track"
      sample={!isLive}
      still="scroll"
      entries={items.map((item) => ({ kind: 'headline', key: item.id, text: item.headline, href: '/intelligence' }))}
    />
  );
}
