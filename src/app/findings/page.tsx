import { bookFor } from '@/lib/updates/book';
import { PageHeader } from '@/components/ScreenKitForms';
import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { DataUnavailable } from '@/components/DataUnavailable';
import { FindingsFeed } from '@/components/findings/FindingsFeed';
import { getDashboardData } from '@/lib/data';
import { getLiveFindings } from '@/lib/findings/server';

export const metadata = { title: 'What Lyra found' };

// Per-user, RLS-scoped live findings - must render at request time, not a build-time demo snapshot.
export const dynamic = 'force-dynamic';

export default async function FindingsPage() {
  const [data, live] = await Promise.all([getDashboardData(), getLiveFindings()]);

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title="What Lyra found" sub="Setups written up, with their evidence" />
        {live.unavailable ? (
          <DataUnavailable what="your findings" />
        ) : (
          <Suspense fallback={<p className="text-xs text-ink-3">Loading findings...</p>}>
            <FindingsFeed book={bookFor(data)} findings={live.findings} statusesUnavailable={live.statusesUnavailable} />
          </Suspense>
        )}
      </div>
    </AppShell>
  );
}
