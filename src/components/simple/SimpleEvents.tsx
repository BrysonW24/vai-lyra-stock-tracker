import { CalendarClock } from 'lucide-react';
import { Notice, PlainRow } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { homeEvents } from '@/lib/home-events';
import { writtenDay } from '@/lib/local-day';
import type { CatalystCategory, DateConfidence } from '@/lib/catalysts';

const CATEGORY: Record<CatalystCategory, string> = {
  ipo: 'IPO',
  funding: 'Funding',
  earnings: 'Earnings',
  product: 'Product',
  launch: 'Launch',
  regulatory: 'Regulatory',
  macro: 'Macro',
};

const CONFIDENCE: Record<DateConfidence, string> = { confirmed: '', expected: 'date expected', rumored: 'date rumoured' };

const ROWS = 3;

/**
 * "Events that could move a name" on Home (home-widgets-extras.html): the dated events in the next seven days from the
 * hand-kept list, three at most; the full list is on the page the arrow opens. When the list has gone stale it says
 * when it was last kept, so an empty week is never read as "nothing is coming".
 */
export function SimpleEvents({ now = new Date(), zone }: { now?: Date; zone?: string | null }) {
  const events = homeEvents(now, zone);
  const old = events.listIsOld
    ? `This list is kept by hand and was last updated ${writtenDay(events.curatedOn)}, ${events.curatedDaysAgo} days ago.`
    : null;
  const shown = events.items.slice(0, ROWS);
  return (
    <SimpleSection
      title="Events that could move a name"
      icon={CalendarClock}
      group="research"
      href="/calendar"
      linkLabel="Open calendar"
      sub={shown.length > 0 ? 'This week' : 'None this week'}
    >
      {shown.length > 0 && (
        <ul data-events>
          {shown.map(({ catalyst, when }) => (
            <li key={catalyst.id} className="border-b border-line last:border-b-0">
              <PlainRow
                name={catalyst.title}
                value={when}
                second={[CATEGORY[catalyst.category], CONFIDENCE[catalyst.dateConfidence], catalyst.tickers.join(' ')].filter(Boolean).join(' · ')}
              />
            </li>
          ))}
        </ul>
      )}
      {old && <Notice headline={old} />}
    </SimpleSection>
  );
}
