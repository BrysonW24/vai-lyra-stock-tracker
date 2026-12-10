import { PILOT_OPENING } from '@/lib/pilot';
import { loadSoloRead } from '@/lib/updates/solo-read';
import type { PublishedRead } from '@/lib/updates/store';
import { readMayBeStale, sessionLabel, STALE_READ_NOTE } from '@/lib/updates/view';
import { pageTitleClass, panelClass, panelSoftClass } from '@/lib/ui';
import { FigureGrid } from '@/components/updates/MarketReadView';

const READ_AT = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'UTC' });

/** Solo's read: figures this copy worked out itself. `read` undefined means still working. */
export function SoloMarketReadView({ read, now = new Date() }: { read: PublishedRead | null | undefined; now?: Date }) {
  return (
    <section className="space-y-3">
      <header className="space-y-1">
        <h1 className={pageTitleClass}>Updates</h1>
        <p className="text-xs text-ink-muted">
          {PILOT_OPENING} The last US session across the names it scans: what moved, and which setups it left. This copy works the figures out itself from public daily
          prices. No model writes commentary here. Research, not advice.
        </p>
      </header>
      {!read ? (
        <div className={`${panelClass} p-4 text-sm text-ink-muted`}>
          {read === undefined ? 'Working out the last session from public prices…' : 'Market read: data unavailable. The prices for the last session could not be read.'}
        </div>
      ) : (
        <>
          <h2 className="text-sm font-semibold text-ink">US session of {sessionLabel(read.session)}</h2>
          {readMayBeStale(read.session, now) && <p className={`${panelSoftClass} p-3 text-xs text-ink-muted`}>{STALE_READ_NOTE}</p>}
          <p className="text-[11px] text-ink-3">Yahoo Finance daily prices, worked out {READ_AT.format(new Date(read.publishedAt))} UTC.</p>
          <FigureGrid figures={read.figures} />
        </>
      )}
    </section>
  );
}

export async function SoloMarketRead({ load = loadSoloRead }: { load?: () => Promise<PublishedRead | null> }) {
  return <SoloMarketReadView read={await load()} />;
}
