import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { CommoditiesCard } from '@/components/CommoditiesCard';
import { getDashboardData } from '@/lib/data';
import { COMMODITIES } from '@/lib/commodities';

export const metadata = { title: 'Commodities' };

export default async function CommoditiesPage() {
  const data = await getDashboardData();
  const aiCount = COMMODITIES.filter((c) => c.ai).length;

  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Commodities" sub="Raw materials behind the AI buildout. Live prices are unavailable." />
        <section className="space-y-2">
          <div className="mt-2 grid grid-cols-2 gap-1.5">
            <div className="terminal-panel rounded-panel p-3">
              <p className="text-xs uppercase tracking-[0.12em] text-ink-3 max-md:text-xs md:truncate">Tracked</p>
              <p className="numeric mt-1 text-xl font-bold text-ink md:text-base">{COMMODITIES.length}</p>
            </div>
            <div className="rounded-cell border border-positive/40 bg-positive-tint p-2">
              <p className="text-xs uppercase tracking-[0.12em] text-positive max-md:text-xs md:truncate">AI-buildout linked</p>
              <p className="numeric mt-1 text-xl font-bold text-positive md:text-base">{aiCount}</p>
            </div>
          </div>
        </section>

        <CommoditiesCard />
      </div>
    </AppShell>
  );
}
