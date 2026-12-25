import { Suspense } from 'react';
import { AppShell } from '@/components/AppShell';
import { Notice } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { FullReadView, type Yours } from '@/components/updates/FullReadView';
import { WorldBoardLoader } from '@/components/updates/WorldBoardView';
import { readMarketPart, readOwnPart, sydneyDay } from '@/lib/circle/full-read-data';
import { getDashboardData } from '@/lib/data';
import { createSupabaseServerClient, createSupabaseServiceClient, getSessionUser } from '@/lib/supabase/server';
import { panelClass } from '@/lib/ui';
import { sessionLabel } from '@/lib/world/text';

export const metadata = { title: 'Full read' };
export const dynamic = 'force-dynamic';
/** The first reader in ten minutes waits for the board, the news and the filings. */
export const maxDuration = 60;

/** Where the Full read button under each Telegram read opens. Anyone can open it: only the reader's own part needs an account. */
export default async function FullReadPage() {
  const data = await getDashboardData();
  const now = Date.now();
  return (
    <AppShell data={data} publicPage>
      <div className="grid min-w-0 grid-cols-1 gap-[12px] pb-28 xl:pb-6">
        <PageHeader title="Full read" sub={`Read ${sessionLabel(sydneyDay(now))}`} backHref="/updates" />
        <ul className={`${panelClass} px-[16px] empty:hidden`}>
          <Suspense fallback={null}>
            <WorldBoardLoader open />
          </Suspense>
        </ul>
        <Suspense fallback={<Notice headline="Reading the markets and the news…" />}>
          <Sections solo={data.mode === 'solo'} now={now} />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Sections({ solo, now }: { solo: boolean; now: number }) {
  const shared = createSupabaseServiceClient();
  const [market, yours] = await Promise.all([readMarketPart(shared, now), yourPart(solo, shared, now)]);
  return <FullReadView market={market.sections} boardRead={market.boardRead} yours={yours} readAt={market.readAt} />;
}

async function yourPart(solo: boolean, shared: ReturnType<typeof createSupabaseServiceClient>, now: number): Promise<Yours> {
  if (solo) return { kind: 'device' };
  const [user, own] = await Promise.all([getSessionUser().catch(() => null), createSupabaseServerClient()]);
  if (!user || !own) return { kind: 'signed-out' };
  return { kind: 'account', sections: await readOwnPart({ shared: shared ?? own, own, user: user.id }, now) };
}
