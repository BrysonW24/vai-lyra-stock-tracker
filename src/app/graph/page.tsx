import { PageHeader } from '@/components/ScreenKitForms';
import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { Action, Notice } from '@/components/ScreenKit';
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
        <PageHeader title="Connections map" sub="How the names connect" />
        {live.unavailable ? (
          <>
            <Notice kind="trouble" headline="This page did not load." lines={['Nothing is shown rather than something out of date.']} />
            <form action="/graph" method="get"><Action quiet wide type="submit">Try again</Action></form>
          </>
        ) : (
          <Suspense fallback={<p className="text-xs text-ink-3">Loading graph...</p>}>
            <InvestigationGraph findings={live.findings} />
          </Suspense>
        )}
      </div>
    </AppShell>
  );
}
