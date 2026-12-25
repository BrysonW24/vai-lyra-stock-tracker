import { Suspense } from 'react';
import { EventList } from './EventList';
import { resultsAreDue, withNewestResults, type EventsRead } from './read-events';

/**
 * The list of events, with its results asked for when they are missing or a day old. The rows already read show at once,
 * and the results join them when they are back.
 */
export function EventsOnPage({ symbol, events }: { symbol: string; events: EventsRead }) {
  if (!resultsAreDue(events)) return <EventList symbol={symbol} {...events} />;
  return (
    <Suspense fallback={<EventList symbol={symbol} {...events} waiting />}>
      <WithResults symbol={symbol} events={events} />
    </Suspense>
  );
}

async function WithResults({ symbol, events }: { symbol: string; events: EventsRead }) {
  return <EventList symbol={symbol} {...await withNewestResults(events, symbol)} />;
}
