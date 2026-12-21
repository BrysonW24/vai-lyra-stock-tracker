import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { groupsBySymbol } from '@/lib/group-names';
import { ResearchQueueView, type CurrentSnapshot } from '@/components/research/ResearchQueueView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Saved' };

export default async function SavedPage() {
  const data = await getDashboardData();
  const current: Record<string, CurrentSnapshot> = {};
  const groups = groupsBySymbol(data.tickers ?? []);
  for (const s of data.signals) {
    // A sample close is not the current price: that name shows no current figure.
    if (s.sample) continue;
    current[s.symbol] = { score: s.score, scoreDelta: s.scoreDelta, close: s.close, closeAt: s.lastUpdated, priceDay: s.priceDay, priceFinal: s.priceFinal, companyName: s.companyName, status: s.status, group: groups[s.symbol] };
  }

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Saved" />
        <ResearchQueueView current={current} watchlist={data.watchlist.map((row) => row.symbol.toUpperCase())} mode={data.mode} />
      </div>
    </AppShell>
  );
}
