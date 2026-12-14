import { Bell } from 'lucide-react';
import { SimpleSection } from '@/components/simple/SimpleSection';
import type { HomeAccount } from '@/lib/home-account';

/** The one line, as the worker would send alerts now. */
export function alertsLine(alerts: NonNullable<HomeAccount['alerts']>): string {
  if (alerts.state === 'off') return 'Off for every name';
  if (alerts.state === 'muted') return 'Muted for every name';
  return alerts.names === 0 ? 'No alerts on yet' : `On for ${alerts.names} ${alerts.names === 1 ? 'name' : 'names'}`;
}

/** "Your alerts" on Home, one line. Left out when it was not read (signed out included). */
export function SimpleAlerts({ alerts }: { alerts: HomeAccount['alerts'] }) {
  if (alerts === null) return null;
  return <SimpleSection title="Your alerts" icon={Bell} href="/account/notifications" linkLabel="Open alert settings" sub={alertsLine(alerts)} />;
}
