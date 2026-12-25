import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { PracticePending, PracticeView } from '@/components/education/PracticeView';
import { getDashboardData } from '@/lib/data';
import { loadPastSetups, type PracticeDb } from '@/lib/practice';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const metadata = { title: 'Practice' };
export const dynamic = 'force-dynamic';

/** The past charts take a read each, so the page's head and outlines show while they come. */
async function PastCharts({ db, solo }: { db: PracticeDb | null; solo: boolean }) {
  const read = await loadPastSetups(db);
  return <PracticeView read={read} solo={solo} triedAt={new Date().toISOString()} />;
}

/** Practice (learn-practice-v3.html): past charts from Lyra's scan history, the Paper Bot, and a look back at a trade. */
export default async function PracticePage() {
  const [data, client] = await Promise.all([getDashboardData(), createSupabaseServerClient().catch(() => null)]);
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-xl pb-28 xl:pb-6">
        <Suspense fallback={<PracticePending />}>
          <PastCharts db={client as unknown as PracticeDb | null} solo={!client || data.lookAround === true} />
        </Suspense>
      </div>
    </AppShell>
  );
}
