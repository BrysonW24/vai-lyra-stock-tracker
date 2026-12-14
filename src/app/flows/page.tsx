import { AppShell } from '@/components/AppShell';
import { PageHeading } from '@/components/PageHeading';
import { CapitalFlowsView } from '@/components/flows/CapitalFlowsView';
import { getDashboardData } from '@/lib/data';

export const metadata = { title: 'Insiders and expansion' };

export default async function FlowsPage() {
  const data = await getDashboardData();

  return (
    <AppShell data={data}>
      <PageHeading>Insiders and expansion</PageHeading>
      <div className="space-y-3 pb-28 xl:pb-6">
        <CapitalFlowsView />
      </div>
    </AppShell>
  );
}
