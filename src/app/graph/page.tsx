import { PageHeader } from '@/components/ScreenKitForms';
import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { DataUnavailable } from '@/components/DataUnavailable';
import { InvestigationGraph } from '@/components/findings/InvestigationGraph';
import { getDashboardData } from '@/lib/data';
import { getLiveFindings } from '@/lib/findings/server';

export const metadata = { title: 'Connections map' };

// Per-user, RLS-scoped live findings - must render at request time, not a build-time demo snapshot.
export const dynamic = 'force-dynamic';

export default async function GraphPage() {
  const [data, live] = await Promise.all([getDashboardData(), getLiveFindings()]);

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Connections map" sub="Explore the companies, buyers and themes behind each finding." />
        {live.unavailable ? (
          <DataUnavailable what="your findings" />
        ) : (
          <Suspense fallback={<p className="text-xs text-ink-3">Loading graph...</p>}>
            <InvestigationGraph findings={live.findings} />
          </Suspense>
        )}
      </div>
    </AppShell>
  );
}
