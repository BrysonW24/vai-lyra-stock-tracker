import { LocalTime } from '@/components/LocalTime';
import { ListCard, PlainRow } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { SourceLink } from '@/components/SourceLink';
import { COMPANY_NOT_CHECKED } from '@/lib/stored-subject';
import contract from '../../../contracts/market-events.json';
import type { MarketEvent, readMarketEvents } from './market-events';

const regionNames = { asia: 'Asia', europe: 'Europe', us: 'US' };
const sessionDate = new Intl.DateTimeFormat('en-AU', { dateStyle: 'medium', timeZone: 'UTC' });
const signedMove = new Intl.NumberFormat('en-AU', { signDisplay: 'exceptZero', maximumFractionDigits: 2 });

function eventTitle(event: MarketEvent): string {
  if (event.kind === 'scheduled') return event.evidence.title || event.subject;

  const move = event.move_pct;
  if (event.kind === 'drawdown') {
    const window = event.evidence.window_sessions ?? contract.names.drawdown_window_sessions;
    return move === null ? `${event.subject} drawdown` : `${event.subject} closed ${Math.abs(move)}% below its ${window}-session high`;
  }

  const index = contract.indexes.find(({ symbol }) => symbol === event.subject);
  const theme = contract.themes.find(({ id }) => id === event.themes[0]);
  const subject = event.kind === 'theme_move'
    ? event.evidence.names?.length === 1 && event.region === 'us'
      ? 'US chip index'
      : `${theme?.label ?? 'Theme'} shares in ${regionNames[event.region]} (median move)`
    : index?.label ?? event.subject;
  return move === null ? subject : `${subject} ${signedMove.format(move)}%`;
}

/** What stands in the row when there is nothing to open: a failed read is said here, never behind a tap. */
const NOTHING = {
  unconfigured: 'The market event source is unavailable in this mode.',
  unavailable: 'Market events could not be loaded. Try reloading.',
  empty: 'No market events to show.',
};

/**
 * Not in explore-wire.html: index, theme and drawdown moves with where each was read, one tap deeper. The read stops at
 * the latest few and can leave some out, so the count is of those shown, and the newest can be a day still to come.
 */
export function MarketEvents({ read }: { read: Awaited<ReturnType<typeof readMarketEvents>> }) {
  const events = read.status === 'available' ? read.events : [];
  return (
    <ListCard label="Latest market events">
      {events.length === 0 ? (
        <PlainRow tall name="Latest market events" second={NOTHING[read.status === 'available' ? 'empty' : read.status]} />
      ) : (
        <OpeningRow name="Latest market events" second={`${events.length === 1 ? 'The latest one, dated' : `The latest ${events.length}, dated to`} ${sessionDate.format(new Date(events[0]!.session_date))}`}>
          <ul className="divide-y divide-line">
            {events.map((event) => (
              <li key={event.id} className="space-y-1 break-words py-2">
                <p className="text-sm font-medium text-ink">{eventTitle(event)}</p>
                <p className="text-xs text-ink-3">
                  {event.kind === 'scheduled' ? 'Scheduled for' : 'Trading session'}{' '}
                  <time dateTime={event.session_date}>{sessionDate.format(new Date(event.session_date))}</time>
                  {' · '}Detected <LocalTime iso={event.detected_at} />
                </p>
                {event.company_check === 'unread' && <p className="text-xs text-ink-2">{COMPANY_NOT_CHECKED}</p>}
                {event.source_name
                  ? <SourceLink name={event.source_name} href={event.source_url} readAt={event.read_at} className="max-w-full flex-wrap !text-xs" />
                  : <p className="text-xs text-ink-3">Source not recorded.{event.read_at && <> Read <LocalTime iso={event.read_at} />.</>}</p>}
                {!event.read_at && <p className="text-xs text-ink-3">Source read time not recorded.</p>}
              </li>
            ))}
          </ul>
        </OpeningRow>
      )}
    </ListCard>
  );
}
