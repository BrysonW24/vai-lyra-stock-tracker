import { AppShell } from '@/components/AppShell';
import { LastGood } from '@/components/LastGood';
import { Notice, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { TryAgain } from '@/components/TryAgain';
import { WhatChanged } from '@/components/world-today/WhatChanged';
import { getDashboardData } from '@/lib/data';
import { dayLabel } from '@/lib/local-day';
import { readWorldToday } from '@/lib/world-today/read';
import { worldOf } from '@/lib/world-today/world';

const TITLE = 'What changed';
export const metadata = { title: TITLE, description: 'The market charts whose direction turned in the last read.' };

export const dynamic = 'force-dynamic';

/** What turned in the last full read: the phone's own page for what a laptop shows beside the wall. */
export default async function WorldChangedPage() {
  const [data, read] = await Promise.all([getDashboardData(), readWorldToday()]);
  const world = read.status === 'ok' && read.full ? worldOf(read.full) : null;
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        <PageHeader title={TITLE} sub={world ? `${world.changed.charts} changed of ${world.read} charts read · to ${dayLabel(world.day)}` : read.status === 'failed' ? 'Could not load' : undefined} backHref="/world" />
        {world && read.status === 'ok' && read.old ? <LastGood headline="The newest charts did not load" day={dayLabel(world.day)} /> : null}
        {world ? <WhatChanged world={world} page /> : null}
        {read.status === 'failed' ? (
          <>
            <Notice kind="trouble" headline="The charts did not load" lines={['Nothing is shown in their place.']} />
            <TryAgain />
          </>
        ) : world ? null : (
          <Notice headline="Nothing to compare yet" lines={['There is no full read of the market charts here.']} />
        )}
        <SourceLine source={world?.publishers} />
      </div>
    </AppShell>
  );
}
