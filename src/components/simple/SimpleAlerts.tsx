import { Bell } from 'lucide-react';
import { SimpleSection } from '@/components/simple/SimpleSection';

/** "Your alerts" on Home, one line. Left out when the count was not read (signed out included). */
export function SimpleAlerts({ names }: { names: number | null }) {
  if (names === null) return null;
  return (
    <SimpleSection
      title="Your alerts"
      icon={Bell}
      href="/account/notifications"
      linkLabel="Open alert settings"
      sub={names === 0 ? 'No alerts on yet' : `On for ${names} ${names === 1 ? 'name' : 'names'}`}
    />
  );
}
