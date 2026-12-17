import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { SampleNote } from '@/components/SampleNote';
import { SupplyChainGraph } from '@/components/supply-chain/SupplyChainGraph';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Who supplies whom' };

/** A link can name the theme to open on: /supply-chain?theme=power-grid (Small Caps, See its value chain). */
export default async function SupplyChainPage({ searchParams }: { searchParams?: Promise<{ theme?: string }> }) {
  const data = await getDashboardData();
  const { theme } = (await searchParams) ?? {};

  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title="Who supplies whom" sub="Explore the links between companies and themes." /></div>
      <div className="mx-auto max-w-3xl space-y-3 pb-28 xl:pb-6">
        <SampleNote label="Written research, not a live feed">
          The supply chains and the companies in them were written up to June 2026.
        </SampleNote>
        <SupplyChainGraph initialSlug={theme} />
      </div>
    </AppShell>
  );
}
