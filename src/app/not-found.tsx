import { Compass, Home } from 'lucide-react';
import { SystemBar, SystemMessage } from '@/components/SystemMessage';
import { TickerQuickSearch } from '@/components/TickerQuickSearch';

/**
 * Branded 404, as system-states.html draws it: one line, one button. The ticker search is the bar's
 * own search, and the scan stays as a quiet link, so nothing a reader could do here before is lost. The
 * link names the scan as its tab and heading do (Today's scan), not the render's older Signal Radar.
 */
export default function NotFound() {
  return (
    <SystemMessage
      bar={<SystemBar search={<TickerQuickSearch />} />}
      icon={Compass}
      title="That page does not exist"
      line="The link may be old."
      action={{ label: 'Back to Home', icon: Home, href: '/' }}
      link={{ label: "Open Today's scan", href: '/radar' }}
    />
  );
}
