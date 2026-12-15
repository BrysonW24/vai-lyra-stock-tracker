'use client';

import { useBookSymbols } from '@/components/briefing/BriefingView';
import { HeadlineRow, TextAction } from '@/components/ScreenKit';
import { BRIEFING_THEME_STYLE, type Briefing } from '@/lib/briefing';
import type { BriefingBook } from '@/lib/updates/book';
import { LocalTime } from '@/components/LocalTime';
import { personalise } from '@/lib/updates/personalise';

/** The same book order as the full briefing, including Solo's device-only symbols. */
export function BriefingPreview({ briefing, book, companies = {} }: {
  briefing: Briefing;
  book: BriefingBook;
  companies?: Record<string, string | undefined>;
}) {
  const holdings = useBookSymbols(book);
  const { holdingsItems, topicItems } = personalise(briefing.items, { holdings, topics: [] });
  const count = briefing.items.length;
  return (
    <>
      {briefing.generatedAt && <p className="text-xs text-ink-3"><LocalTime iso={briefing.generatedAt} /></p>}
      <ul>
        {[...holdingsItems, ...topicItems].slice(0, 2).map((item) => (
          <HeadlineRow
            key={item.headline}
            title={item.headline}
            symbol={item.ticker || undefined}
            meta={[item.ticker, companies[item.ticker] ?? BRIEFING_THEME_STYLE[item.theme].label, item.sources[0]?.label].filter(Boolean).join(' · ')}
            href="/briefing"
          />
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-3">{count === 1 ? '1 item, checked against its source.' : `${count} items, each checked against its source.`}</p>
      <TextAction href="/briefing" label="Earlier briefings" />
    </>
  );
}
