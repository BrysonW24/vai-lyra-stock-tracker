import { AppShell } from '@/components/AppShell';
import { PageHeading } from '@/components/PageHeading';
import { SampleNote } from '@/components/SampleNote';
import { SupplyChainGraph } from '@/components/supply-chain/SupplyChainGraph';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Who supplies whom' };

export default async function SupplyChainPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <PageHeading>Who supplies whom</PageHeading>
      <div className="space-y-3 pb-28 xl:pb-6">
        <SampleNote label="Written research, not a live feed">
          The supply chains and the companies in them were written up to June 2026.
        </SampleNote>
        <SupplyChainGraph />
      </div>
    </AppShell>
  );
}
