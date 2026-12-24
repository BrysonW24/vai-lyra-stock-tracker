import { AppShell } from '@/components/AppShell';
import { PracticeView } from '@/components/education/PracticeView';
import { getDashboardData } from '@/lib/data';
import { loadPastSetups, type PracticeDb } from '@/lib/practice';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const metadata = { title: 'Practice' };
export const dynamic = 'force-dynamic';

/** Practice (learn-practice.html): past setups from Lyra's scan history, the Paper Bot, and a look back at a trade. */
export default async function PracticePage() {
  const [data, client] = await Promise.all([getDashboardData(), createSupabaseServerClient().catch(() => null)]);
  const read = await loadPastSetups(client as unknown as PracticeDb | null);
  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-xl pb-28 xl:pb-6">
        <PracticeView read={read} solo={!client || data.lookAround === true} />
      </div>
    </AppShell>
  );
}
