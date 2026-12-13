import { LocalTime } from '@/components/LocalTime';
import { SourceLink } from '@/components/SourceLink';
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

export function MarketEvents({ read }: { read: Awaited<ReturnType<typeof readMarketEvents>> }) {
  return (
    <section aria-labelledby="wire-market-events" className="terminal-panel rounded-panel p-4">
      <h2 id="wire-market-events" className="text-sm font-semibold text-ink">Latest market events</h2>
      {read.status === 'unconfigured' && <p className="mt-2 text-xs text-ink-3">The market event source is unavailable in this mode.</p>}
      {read.status === 'unavailable' && <p className="mt-2 text-xs text-ink-3">Market events could not be loaded. Try reloading.</p>}
      {read.status === 'available' && (
        read.events.length === 0
          ? <p className="mt-2 text-xs text-ink-3">No market events have been recorded.</p>
          : (
            <ul className="mt-2 divide-y divide-line">
              {read.events.map((event) => (
                <li key={event.id} className="space-y-1 break-words py-2">
                  <p className="text-sm font-medium text-ink">{eventTitle(event)}</p>
                  <p className="text-xs text-ink-3">
                    {event.kind === 'scheduled' ? 'Scheduled for' : 'Trading session'}{' '}
                    <time dateTime={event.session_date}>{sessionDate.format(new Date(event.session_date))}</time>
                    {' · '}Detected <LocalTime iso={event.detected_at} />
                  </p>
                  {event.source_name
                    ? <SourceLink name={event.source_name} href={event.source_url} readAt={event.read_at} className="max-w-full flex-wrap !text-xs" />
                    : <p className="text-xs text-ink-3">Source not recorded.{event.read_at && <> Read <LocalTime iso={event.read_at} />.</>}</p>}
                  {!event.read_at && <p className="text-xs text-ink-3">Source read time not recorded.</p>}
                </li>
              ))}
            </ul>
          )
      )}
    </section>
  );
}
