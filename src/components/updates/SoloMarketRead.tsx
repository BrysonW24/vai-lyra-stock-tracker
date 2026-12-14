import { PILOT_OPENING } from '@/lib/pilot';
import { loadSoloRead, type SoloRead } from '@/lib/updates/solo-read';
import { sessionLabel } from '@/lib/world/text';
import { panelClass } from '@/lib/ui';
import { PageHeader } from '@/components/ScreenKitForms';
import { ReadBody } from '@/components/updates/MarketReadView';
import { ScanCoverageLine } from '@/components/ScanCoverageLine';

import { LocalTime } from '@/components/LocalTime';

/** Solo's read: figures this copy worked out itself. `read` undefined means still working. */
export function SoloMarketReadView({ read, now = new Date() }: { read: SoloRead | null | undefined; now?: Date }) {
  const method = (
    <p>
      {PILOT_OPENING} The last US session across the names it scans: what moved, and which setups it left. This copy works the figures out itself from public daily
      prices. No model writes commentary here.
    </p>
  );
  return (
    <section className="space-y-3">
      <PageHeader title="Updates" sub={read ? `US session · ${sessionLabel(read.session)}` : undefined} />
      {!read ? (
        <>
          <div className={`${panelClass} p-4 text-sm text-ink-muted`}>
            {read === undefined ? 'Working out the last session from public prices…' : 'Market read: data unavailable. The prices for the last session could not be read.'}
          </div>
          <div className="text-sm text-ink-2">{method}</div>
        </>
      ) : (
        <ReadBody
          read={read}
          view={read.view}
          now={now}
          about={
            <div className="space-y-2">
              {method}
              <p>
                Yahoo Finance daily prices. Prices worked out <LocalTime iso={read.publishedAt} />.
              </p>
              <ScanCoverageLine data={{ mode: 'solo' }} />
            </div>
          }
        />
      )}
    </section>
  );
}

export async function SoloMarketRead({ load = loadSoloRead }: { load?: () => Promise<SoloRead | null> }) {
  return <SoloMarketReadView read={await load()} />;
}
