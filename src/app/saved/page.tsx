import { AppShell } from '@/components/AppShell';
import { PageHeading } from '@/components/PageHeading';
import { ResearchQueueView, type CurrentSnapshot } from '@/components/research/ResearchQueueView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Saved' };

export default async function SavedPage() {
  const data = await getDashboardData();
  const current: Record<string, CurrentSnapshot> = {};
  for (const s of data.signals) {
    // A sample close is not the current price: that name shows no current figure.
    if (s.sample) continue;
    current[s.symbol] = { score: s.score, scoreDelta: s.scoreDelta, close: s.close, closeAt: s.lastUpdated, companyName: s.companyName, status: s.status };
  }

  return (
    <AppShell data={data}>
      <PageHeading>Saved</PageHeading>
      <div className="space-y-3 pb-28 xl:pb-6">
        <ResearchQueueView current={current} />
      </div>
    </AppShell>
  );
}
