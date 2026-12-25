import { MoodArc } from '@/components/market-mood/MoodPictures';
import { GAUGE_LINE } from '@/components/market-mood/MarketMood';
import { HeadlineRow } from '@/components/ScreenKit';
import { dayLabel } from '@/lib/local-day';
import { missing, scored, sourcesOf } from '@/lib/market-mood/mood';
import type { MoodRead } from '@/lib/market-mood/read';

/** The reading on the World board, headed by its market. The crypto figure is another sum for another market, and keeps its own row. */
export function MoodOnBoard({ read }: { read: MoodRead | null }) {
  if (read?.status !== 'ok' || read.latest.reading === null) return null;
  const mood = read.latest;
  return (
    <section aria-label="US shares" className="grid gap-[8px]">
      <h3 className="text-body font-semibold text-ink">US shares</h3>
      <MoodArc reading={read.latest.reading} />
      <p className="text-sub text-ink-2">{GAUGE_LINE}</p>
      <p className="text-small text-ink-3">{`${dayLabel(mood.as_of)} close · Lyra's sum from ${sourcesOf(mood)} closes`}</p>
      <ul>
        <HeadlineRow href="/world/mood" title="Market mood" meta={missing(mood).length ? `From ${scored(mood).length} of ${mood.parts.length} parts` : 'Its five parts'} />
      </ul>
    </section>
  );
}
