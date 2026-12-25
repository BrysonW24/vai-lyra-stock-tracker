import { AppShell } from '@/components/AppShell';
import { TrackRecordView } from '@/components/track-record/TrackRecordView';
import { getDashboardData } from '@/lib/data';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export const metadata = {
  title: 'How past signals did',
  description: 'How Lyra\'s signals have actually resolved - measured from real labelled outcomes, not a backtest.',
};

export default async function TrackRecordPage() {
  const [data, client] = await Promise.all([getDashboardData(), createSupabaseServerClient().catch(() => null)]);
  return (
    <AppShell data={data}>
      {/* Their own pretend trades are for someone signed in: not for a visitor on Look around, nor a site with no accounts. */}
      <TrackRecordView mine={client !== null && data.lookAround !== true} />
    </AppShell>
  );
}
