import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { LatestBriefing } from '@/components/briefing/LatestBriefing';
import { CheckInCard } from '@/components/preferences/CheckInCard';
import { MarketReadView } from '@/components/updates/MarketReadView';
import { ScanCoverageLine } from '@/components/ScanCoverageLine';
import { SourceLine } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { SoloMarketRead, SoloMarketReadView } from '@/components/updates/SoloMarketRead';
import { WorldBoardLoader } from '@/components/updates/WorldBoardView';
import { getBriefings } from '@/lib/briefing-live';
import { getDashboardData } from '@/lib/data';
import { checkInOn } from '@/lib/preferences/check-in';
import { bookFor } from '@/lib/updates/book';
import { loadFacts, loadLatestRead, updatesAvailable, type PublishedRead } from '@/lib/updates/store';
import { sessionView } from '@/lib/updates/session-view';
import { briefingDayLabel, briefingHasStopped } from '@/lib/briefing';
import { panelClass } from '@/lib/ui';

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

  // The rows are drawn only from the very facts the published words were written from.
  const view = read ? await viewFor(read) : null;
  const briefing = briefings.briefings[0];

  return (
    <AppShell data={data} publicPage>
      <div className="space-y-3 pb-28 xl:pb-6">
        {solo ? (
          <Suspense fallback={<SoloMarketReadView read={undefined} />}>
            <SoloMarketRead />
          </Suspense>
        ) : (
          <MarketReadView read={read} available={available} view={view} />
        )}
        <ul className={`${panelClass} px-4`}>
          <Suspense fallback={null}>
            <WorldBoardLoader />
          </Suspense>
          <OpeningRow name="Evening briefing" second={briefingLine(briefing?.date)}>
            <LatestBriefing briefing={briefing} book={bookFor(data)} />
          </OpeningRow>
        </ul>
        {checkInOn() && <CheckInCard />}
        {!solo && <ScanCoverageLine data={data} />}
        <SourceLine source="Daily closes: Yahoo Finance" />
      </div>
    </AppShell>
  );
}

async function viewFor(read: PublishedRead) {
  try {
    const facts = await loadFacts(read.session);
    return facts && facts.hash === read.factsHash ? sessionView(facts, 'worker') : null;
  } catch {
    return null;
  }
}

function briefingLine(date: string | undefined): string {
  if (!date) return 'None published yet';
  return briefingHasStopped(date, Date.now()) ? `None since ${briefingDayLabel(date)}` : briefingDayLabel(date);
}
