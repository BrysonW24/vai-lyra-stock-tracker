import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { GovAwardsLoading } from '@/components/gov/GovAwardsLoading';
import { GovAwardsRead } from '@/components/gov/GovAwardsRead';
import { getDashboardData } from '@/lib/data';

/** The page carries the name the menu opens it by (nav-pages.ts). explore-awards.html heads it Gov Awards, the name it had before. */
const TITLE = 'Government contracts';

export const metadata = { title: TITLE };

// Kept dynamic so awards read since the last view are picked up.
export const dynamic = 'force-dynamic';
/** Room to finish reading USAspending after the page has answered. */
export const maxDuration = 60;

export default async function AwardsPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        <Suspense fallback={<GovAwardsLoading title={TITLE} />}>
          <GovAwardsRead title={TITLE} data={data} />
        </Suspense>
      </div>
    </AppShell>
  );
}
