import { PageHeader } from '@/components/ScreenKitForms';
import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { Action, Notice, SourceLine } from '@/components/ScreenKit';
import { InvestigationGraph } from '@/components/findings/InvestigationGraph';
import { getDashboardData } from '@/lib/data';
import { getLiveFindings } from '@/lib/findings/server';
import { industryOf } from '@/lib/home-words';

export const metadata = { title: 'Connections map' };

// Per-user, RLS-scoped live findings - must render at request time, not a build-time demo snapshot.
export const dynamic = 'force-dynamic';

export default async function GraphPage() {
  const [data, live] = await Promise.all([getDashboardData(), getLiveFindings()]);
  const industries: Record<string, string> = {};
  for (const { symbol } of data.tickers) {
    const industry = industryOf(data, symbol);
    if (industry) industries[symbol] = industry;
  }

  return (
    <AppShell data={data}>
      {/* One reading column at 1280. */}
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        {live.unavailable ? (
          <>
            <PageHeader title="Connections map" sub="Could not load" />
            <Notice kind="trouble" headline="This page did not load." lines={['Nothing is shown rather than something out of date.']} />
            <form action="/graph" method="get"><Action quiet wide type="submit">Try again</Action></form>
            <SourceLine words="Drawn from your findings, no earlier read kept" />
          </>
        ) : (
          // The map heads its own page: an opened name takes the title's place.
          <Suspense fallback={<PageHeader title="Connections map" sub="How the names connect" />}>
            <InvestigationGraph findings={live.findings} industries={industries} />
          </Suspense>
        )}
      </div>
    </AppShell>
  );
}
