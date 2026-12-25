import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { LastGood } from '@/components/LastGood';
import { Notice, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { TryAgain } from '@/components/TryAgain';
import { ChartPage } from '@/components/world-today/ChartPage';
import { getDashboardData } from '@/lib/data';
import { dayLabel } from '@/lib/local-day';
import { readWorldToday } from '@/lib/world-today/read';
import { factsOf } from '@/lib/world-today/world';

type Props = { params: Promise<{ chart: string }> };

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: factsOf((await params).chart, null)?.name ?? 'The world today' };
}

/** One market chart's facts, where a tile of The world today opens. */
export default async function WorldChartPage({ params }: Props) {
  const { chart } = await params;
  if (!factsOf(chart, null)) notFound();
  const [data, read] = await Promise.all([getDashboardData(), readWorldToday()]);
  // Its own newest day, even from a run with too few charts for the wall: the date is beside it.
  const facts = factsOf(chart, read.status === 'ok' ? read.latest : null)!;
  const failed = read.status === 'failed';
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:max-w-[1160px] xl:pb-6">
        <PageHeader title={facts.name} sub={failed ? 'Could not load' : facts.state === 'ok' && facts.day ? `${facts.group} · ${dayLabel(facts.day)}` : facts.group} backHref="/world" />
        {failed ? (
          <>
            <Notice kind="trouble" headline="This chart did not load" lines={['Nothing is shown in its place.']} />
            <TryAgain />
          </>
        ) : (
          <>
            {read.status === 'ok' && read.old ? <LastGood headline="The newest charts did not load" day={dayLabel(facts.state === 'ok' && facts.day ? facts.day : read.latest.summary.as_of)} /> : null}
            <ChartPage facts={facts} />
          </>
        )}
        <SourceLine source={facts.source} />
      </div>
    </AppShell>
  );
}
