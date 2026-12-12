import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { LatestBriefing } from '@/components/briefing/LatestBriefing';
import { CheckInCard } from '@/components/preferences/CheckInCard';
import { MarketReadView } from '@/components/updates/MarketReadView';
import { ScanCoverageLine } from '@/components/ScanCoverageLine';
import { SoloMarketRead, SoloMarketReadView } from '@/components/updates/SoloMarketRead';
import { WorldBoardLoader } from '@/components/updates/WorldBoardView';
import { getBriefings } from '@/lib/briefing-live';
import { getDashboardData } from '@/lib/data';
import { checkInOn } from '@/lib/preferences/check-in';
import { bookFor } from '@/lib/updates/book';
import { loadLatestRead, updatesAvailable, type PublishedRead } from '@/lib/updates/store';

export const metadata = { title: 'Updates' };
export const dynamic = 'force-dynamic';
/** Solo's first reader after a close waits for a price read of every listed name. */
export const maxDuration = 60;

/**
 * Updates - the home of what Lyra writes for its readers, free and with no account: the market
 * read of the last US session and the newest evening briefing, both published by writers on GitHub
 * runners through /api/updates/publish and kept in the shared store. The words are the same for
 * everyone; the briefing's items are ordered by the reader's own book, in their browser or from
 * their account.
 *
 * Solo is not sent that read. It has no writer, so it works out its own figures (solo-read.ts).
 */
export default async function UpdatesPage() {
  const available = updatesAvailable();
  // A store that does not answer is "no read to show", and a board that cannot be read is no board -
  // never a broken page. The board streams in behind its own Suspense boundary, so the read is never
  // held up by forty quotes from Yahoo, however slowly they come.
  const [data, briefings] = await Promise.all([getDashboardData(), getBriefings(1)]);
  const solo = data.mode === 'solo';
  const read = !solo && available ? await loadLatestRead().catch(() => null as PublishedRead | null) : null;

  return (
    <AppShell data={data} publicPage>
      <div className="space-y-6 pb-28 xl:pb-6">
        <ScanCoverageLine data={data} />
        {solo ? (
          <Suspense fallback={<SoloMarketReadView read={undefined} />}>
            <SoloMarketRead />
          </Suspense>
        ) : (
          <MarketReadView read={read} available={available} />
        )}
        {checkInOn() && <CheckInCard />}
        <LatestBriefing briefing={briefings.briefings[0]} book={bookFor(data)} />
        <Suspense fallback={null}>
          <WorldBoardLoader />
        </Suspense>
      </div>
    </AppShell>
  );
}
