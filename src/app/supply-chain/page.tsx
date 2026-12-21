import { AppShell } from '@/components/AppShell';
import { SupplyChainGraph } from '@/components/supply-chain/SupplyChainGraph';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Who supplies whom' };

/**
 * explore-supply-chain.html: a theme's chain from demand down to the bottleneck. A link can name the
 * theme to open on: /supply-chain?theme=power-grid (Small Caps, See its value chain; Back from a link).
 */
export default async function SupplyChainPage({ searchParams }: { searchParams?: Promise<{ theme?: string }> }) {
  const data = await getDashboardData();
  const { theme } = (await searchParams) ?? {};

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl pb-28 xl:pb-6">
        <SupplyChainGraph initialSlug={theme} />
      </div>
    </AppShell>
  );
}
