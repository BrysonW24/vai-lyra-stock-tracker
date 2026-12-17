import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { ChartsView } from '@/components/charts/ChartsView';
import { getDashboardData } from '@/lib/data';
import { getEconomyRead } from '@/lib/economy/live';

export const metadata = { title: 'Charts' };

// The stored ABS and RBA series are cached per series and degrade to a gap; dynamic so a fresh release shows.
export const dynamic = 'force-dynamic';

export default async function ChartsPage() {
  const data = await getDashboardData();
  // The sample tour draws its own boards; every other mode draws the stored series.
  const economy = data.mode === 'demo' ? undefined : [...new Map((await getEconomyRead({ charts: true })).questions.flatMap((q) => q.indicators).map((i) => [i.id, i])).values()];

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="Charts" sub="Any series Lyra holds, drawn" /></div>
      <div className="space-y-3 pb-28 xl:pb-6">
        <ChartsView data={data} economy={economy} />
      </div>
    </AppShell>
  );
}
