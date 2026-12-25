import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { ChartsView } from '@/components/charts/ChartsView';
import { getDashboardData } from '@/lib/data';
import { getEconomyRead } from '@/lib/economy/live';
import { readChartedCloses } from '@/lib/world/charted';

export const metadata = { title: 'Charts' };

// The stored ABS and RBA series are cached per series and degrade to a gap; dynamic so a fresh release shows.
export const dynamic = 'force-dynamic';

export default async function ChartsPage() {
  const data = await getDashboardData();
  // The sample tour draws its own boards; every other mode draws the stored series and Lyra's recorded closes.
  const [read, stored] = data.mode === 'demo' ? [undefined, undefined] : await Promise.all([getEconomyRead({ charts: true }), readChartedCloses()]);
  const economy = read && [...new Map(read.questions.flatMap((q) => q.indicators).map((i) => [i.id, i])).values()];

  return (
    <AppShell data={data}>
      {/* explore-charts.html: one reading column at 1280. */}
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        <PageHeader title="Charts" sub={data.unavailable && data.mode === 'supabase' ? 'Could not load' : 'Any series Lyra holds, drawn'} />
        <ChartsView data={data} economy={economy} stored={stored} />
      </div>
    </AppShell>
  );
}
