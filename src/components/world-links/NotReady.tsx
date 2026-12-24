import { Waypoints } from 'lucide-react';
import { Action, EmptyState, Notice } from '@/components/ScreenKit';
import { TryAgain } from '@/components/TryAgain';

/** Both pages with nothing to draw: a read that failed says so, and is never shown as "no link" or "no cases". */
export function NotReady({ status }: { status: 'none' | 'empty' | 'failed' }) {
  if (status === 'failed') {
    return (
      <>
        <Notice kind="trouble" headline="This did not load" lines={['Nothing is shown rather than something old.']} />
        <TryAgain />
      </>
    );
  }
  return (
    <section className="terminal-panel rounded-card">
      <EmptyState
        icon={Waypoints}
        group="research"
        line={status === 'none' ? 'No market charts here' : 'The first sums are on their way'}
        second={status === 'none' ? 'They need a database, which this copy of Lyra does not have.' : 'Lyra works them out each weekday.'}
        action={<Action quiet href="/world">The world today</Action>}
      />
    </section>
  );
}
