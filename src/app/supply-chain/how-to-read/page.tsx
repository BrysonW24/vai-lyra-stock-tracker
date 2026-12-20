import { AppShell } from '@/components/AppShell';
import { SupplyChainReading } from '@/components/supply-chain/SupplyChainReading';
import { getDashboardData } from '@/lib/data';
import { getThemes } from '@/lib/world-radar';

export const metadata = {
  title: 'How to read the chain',
  description: 'What demand, tiers, tightness and exposure mean on a supply chain, and the theme thesis behind it.',
};

/** The supply chain's How it works, for the theme the chain was on: /supply-chain/how-to-read?theme=power-grid. */
export default async function SupplyChainReadingPage({ searchParams }: { searchParams?: Promise<{ theme?: string }> }) {
  const data = await getDashboardData();
  const { theme: slug } = (await searchParams) ?? {};
  const themes = getThemes();
  const theme = themes.find((t) => t.slug === slug) ?? themes[0];

  return <AppShell data={data}>{theme ? <SupplyChainReading theme={theme} /> : null}</AppShell>;
}
