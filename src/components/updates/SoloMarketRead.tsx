import type { ReactNode } from 'react';
import { MarketReadView } from '@/components/updates/MarketReadView';
import { ScanCoverageLine } from '@/components/ScanCoverageLine';
import type { SessionView } from '@/lib/updates/session-view';
import { loadSoloRead, type SoloRead } from '@/lib/updates/solo-read';

type Rows = { now?: Date; children?: ReactNode; afterRows?: ReactNode; names?: ReactNode; worth?: (view: SessionView) => ReactNode; story?: ReactNode };

/** Solo's own figures, with no published commentary. Its timestamp is the computation time. */
export function SoloMarketReadView({ read, ...rows }: Rows & { read: SoloRead | null | undefined }) {
  return (
    <MarketReadView
      solo
      available
      read={read}
      view={read?.view}
      computedAt={read?.publishedAt}
      coverage={<ScanCoverageLine data={{ mode: 'solo' }} />}
      {...rows}
    />
  );
}

export async function SoloMarketRead({ load = loadSoloRead, ...rows }: Rows & { load?: () => Promise<SoloRead | null> }) {
  return <SoloMarketReadView read={await load().catch(() => null)} {...rows} />;
}
