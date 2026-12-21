import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { SupplyChainLink } from '@/components/supply-chain/SupplyChainGraph';
import { linkPage } from '@/components/supply-chain/chain';
import { getDashboardData } from '@/lib/data';
import { getThemes, getNodesForTheme } from '@/lib/world-radar';

export function generateStaticParams(): { link: string }[] {
  return getThemes().flatMap((theme) => getNodesForTheme(theme.slug).map((node) => ({ link: node.id })));
}

/** The tab is named for the link: "Transformers and switchgear · Lyra". */
export async function generateMetadata({ params }: { params: Promise<{ link: string }> }) {
  const { link } = await params;
  return { title: linkPage(link)?.link.node.name ?? 'Supply chain link' };
}

/** explore-supply-chain.html, second frame: one link of a chain, opened from its row. */
export default async function SupplyChainLinkPage({ params }: { params: Promise<{ link: string }> }) {
  const { link } = await params;
  if (!linkPage(link)) notFound();
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl pb-28 xl:pb-6">
        <SupplyChainLink id={link} />
      </div>
    </AppShell>
  );
}
